import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from '@obravecina/domain';
import {
  AlmacenFotosEnMemoria,
  MemoriaOperacion,
  RegistroCronEnMemoria,
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioReducidasEnMemoria,
} from '@obravecina/adapters-local';
import type { EntradaAuditoriaNueva, RepositorioConservacion } from '@obravecina/ports';
import { crearRutaCron, tareaFotosConservacion } from './cron.js';

/**
 * T088 (FR-019, FR-020, SC-007; D-143): la tarea `fotos_conservacion` borra lo que cumplió su
 * plazo (las fotos sin moderar y las aprobadas de obras terminadas) y nada de obras activas o
 * reabiertas. Deja una entrada por obra y plazo, sin datos de las fotos. Con el reloj adelantado.
 */

const DIA_MS = 86_400_000;
const AHORA = new Date('2026-12-15T15:00:00Z');
const CUARENTENA = numeroVigente('fotos.cuarentena_max_dias');
const TRAS_CIERRE = numeroVigente('fotos.aprobadas_tras_cierre_dias');
const hace = (dias: number, desde = AHORA) => new Date(desde.getTime() - dias * DIA_MS);

async function preparar() {
  const almacen = new AlmacenFotosEnMemoria();
  const operacion = new MemoriaOperacion({
    almacen,
    reducidas: new RepositorioReducidasEnMemoria(),
  });
  const siembra = operacion.siembraConservacion;
  const municipalidadId = crypto.randomUUID();
  const { obraId, puntoId } = await siembra.obraConPunto(municipalidadId);
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  const sucias: string[] = [];
  paginaPublica.marcarSucia = async (id) => void sucias.push(id);
  const auditoria: EntradaAuditoriaNueva[] = [];
  const reloj = new RelojFijo(AHORA);
  const tarea = (conservacion: RepositorioConservacion = operacion) =>
    tareaFotosConservacion({
      conservacion,
      paginaPublica,
      reloj,
      datos: { auditar: async (e) => void auditoria.push(e) },
    });
  return {
    almacen,
    operacion,
    siembra,
    municipalidadId,
    obraId,
    puntoId,
    sucias,
    auditoria,
    tarea,
    reloj,
  };
}

describe('tarea fotos_conservacion (D-143)', () => {
  it('borra las sin moderar al cumplir fotos.cuarentena_max_dias y deja las recientes', async () => {
    const t = await preparar();
    const vencida = await t.siembra.captura(
      t.puntoId,
      'en_cuarentena',
      hace(CUARENTENA + 1),
      'cuarentena/a.webp',
    );
    const reciente = await t.siembra.captura(
      t.puntoId,
      'en_cuarentena',
      hace(CUARENTENA - 1),
      'cuarentena/b.webp',
    );
    const tarea = t.tarea();
    expect(tarea.nombre).toBe('fotos_conservacion');
    expect(await tarea.correr(AHORA)).toBe(1);
    expect(await t.siembra.existeCaptura(vencida)).toBe(false);
    expect(await t.almacen.existe('cuarentena/a.webp')).toBe(false);
    expect(await t.siembra.existeCaptura(reciente)).toBe(true);
    // Con el reloj adelantado, la reciente también vence.
    expect(await t.tarea().correr(new Date(AHORA.getTime() + 3 * DIA_MS))).toBe(1);
    expect(await t.siembra.existeCaptura(reciente)).toBe(false);
  });

  it('borra las aprobadas de una obra terminada al cumplir fotos.aprobadas_tras_cierre_dias', async () => {
    const t = await preparar();
    const aprobada = await t.siembra.captura(t.puntoId, 'aprobada', hace(30), 'aprobadas/a.webp');
    await t.siembra.estadoObra(t.obraId, 'terminada', hace(TRAS_CIERRE - 1));
    expect(await t.tarea().correr(AHORA)).toBe(0);
    expect(await t.siembra.existeCaptura(aprobada)).toBe(true);
    expect(await t.tarea().correr(new Date(AHORA.getTime() + 2 * DIA_MS))).toBe(1);
    expect(await t.siembra.existeCaptura(aprobada)).toBe(false);
    expect(await t.almacen.existe('aprobadas/a.webp')).toBe(false);
  });

  it('no borra nada de una obra activa ni de una reabierta, por mucho que pase el tiempo', async () => {
    const t = await preparar();
    const aprobada = await t.siembra.captura(t.puntoId, 'aprobada', hace(5000), 'aprobadas/a.webp');
    const muyLejos = new Date(AHORA.getTime() + 20 * 365 * DIA_MS);
    expect(await t.tarea().correr(muyLejos)).toBe(0);
    await t.siembra.estadoObra(t.obraId, 'terminada', hace(TRAS_CIERRE + 10));
    await t.siembra.estadoObra(t.obraId, 'activa'); // reabierta: el plazo se suspende
    expect(await t.tarea().correr(muyLejos)).toBe(0);
    expect(await t.siembra.existeCaptura(aprobada)).toBe(true);
    expect(t.auditoria).toHaveLength(0);
    expect(t.sucias).toHaveLength(0);
  });

  it('escribe una entrada por obra y plazo, con la cantidad y sin datos de las fotos (FR-020)', async () => {
    const t = await preparar();
    for (const n of [1, 2, 3])
      await t.siembra.captura(
        t.puntoId,
        'en_cuarentena',
        hace(CUARENTENA + n),
        `cuarentena/${n}.webp`,
      );
    await t.siembra.captura(t.puntoId, 'aprobada', hace(40), 'aprobadas/z.webp');
    await t.siembra.estadoObra(t.obraId, 'terminada', hace(TRAS_CIERRE + 1));
    expect(await t.tarea().correr(AHORA)).toBe(4);
    const entradas = t.auditoria.filter((e) => e.accion === 'fotos.borradas_por_plazo');
    expect(entradas).toHaveLength(2);
    expect(
      entradas
        .map((e) => e.detalle)
        .sort((a, b) => String(a?.['plazo']).localeCompare(String(b?.['plazo']))),
    ).toEqual([
      { obraId: t.obraId, plazo: 'cuarentena', cantidad: 3 },
      { obraId: t.obraId, plazo: 'tras_cierre', cantidad: 1 },
    ]);
    for (const e of entradas) {
      expect(e).toMatchObject({
        municipalidad_id: t.municipalidadId,
        persona_id: 'sistema',
        elemento_tipo: 'foto',
        elemento_id: t.obraId,
      });
      expect(JSON.stringify(e)).not.toMatch(/webp|capturaId|objeto/);
    }
  });

  it('registra borrados_por_plazo y marca la instantánea pública como sucia', async () => {
    const t = await preparar();
    await t.siembra.captura(t.puntoId, 'en_cuarentena', hace(CUARENTENA + 2), 'cuarentena/a.webp');
    await t.siembra.captura(t.puntoId, 'en_cuarentena', hace(CUARENTENA + 3), 'cuarentena/b.webp');
    await t.tarea().correr(AHORA);
    expect(t.operacion.borrados).toEqual([
      { obraId: t.obraId, plazo: 'cuarentena', cantidad: 2, ejecutadoEn: AHORA },
    ]);
    expect(t.sucias).toEqual([t.obraId]);
  });

  it('es idempotente: una segunda corrida no borra ni anota nada más', async () => {
    const t = await preparar();
    await t.siembra.captura(t.puntoId, 'en_cuarentena', hace(CUARENTENA + 2), 'cuarentena/a.webp');
    expect(await t.tarea().correr(AHORA)).toBe(1);
    expect(await t.tarea().correr(AHORA)).toBe(0);
    expect(t.auditoria).toHaveLength(1);
    expect(t.operacion.borrados).toHaveLength(1);
  });

  it('retoma un borrado interrumpido: lo que ya se borró a medias se termina en la siguiente corrida', async () => {
    const t = await preparar();
    const id = await t.siembra.captura(
      t.puntoId,
      'en_cuarentena',
      hace(CUARENTENA + 2),
      'cuarentena/a.webp',
    );
    const otra = await t.siembra.captura(
      t.puntoId,
      'en_cuarentena',
      hace(CUARENTENA + 3),
      'cuarentena/b.webp',
    );
    // Una corrida anterior borró el objeto de `id` y cayó antes de borrar la fila.
    await t.almacen.borrar('cuarentena/a.webp');
    // Y en esta, la base falla una vez con `otra`: la tarea sigue con las demás.
    let fallos = 1;
    const inestable: RepositorioConservacion = {
      vencidas: (ahora, limite) => t.operacion.vencidas(ahora, limite),
      registrarBorrado: (...a) => t.operacion.registrarBorrado(...a),
      borrarCaptura: async (capturaId) => {
        if (capturaId === otra && fallos-- > 0) throw new Error('caída de prueba');
        return t.operacion.borrarCaptura(capturaId);
      },
    };
    expect(await t.tarea(inestable).correr(AHORA)).toBe(1);
    expect(await t.siembra.existeCaptura(id)).toBe(false);
    expect(await t.siembra.existeCaptura(otra)).toBe(true);
    // La siguiente corrida termina lo que quedó.
    expect(await t.tarea(inestable).correr(AHORA)).toBe(1);
    expect(await t.siembra.existeCaptura(otra)).toBe(false);
    expect(t.operacion.borrados.reduce((n, b) => n + b.cantidad, 0)).toBe(2);
  });

  it('respeta el límite por corrida (publica.reducidas_por_corrida) y sigue en la próxima', async () => {
    const t = await preparar();
    const limite = numeroVigente('publica.reducidas_por_corrida');
    for (let n = 0; n < limite + 5; n++)
      await t.siembra.captura(
        t.puntoId,
        'en_cuarentena',
        hace(CUARENTENA + 2),
        `cuarentena/${n}.webp`,
      );
    expect(await t.tarea().correr(AHORA)).toBe(limite);
    expect(await t.tarea().correr(AHORA)).toBe(5);
  });

  it('usa el plazo de la municipalidad, no el del código, cuando ella lo baja', async () => {
    const t = await preparar();
    const m = await t.operacion.crearMunicipalidad(
      { nombre: 'Municipalidad Demo', pais: 'pe', demostracion: false },
      { id: 'op', nombre: 'Operador' },
      AHORA,
    );
    if (m.tipo !== 'creada') throw new Error(m.tipo);
    await t.operacion.crearPrimeraAdministradora(m.municipalidad.id, {
      id: 'adm',
      correo: 'a@demo.example',
      nombre: 'Ana',
    });
    await t.operacion.siembra.activarAdministradora('adm');
    const { puntoId } = await t.siembra.obraConPunto(m.municipalidad.id);
    const r = await t.operacion.fijar(
      { id: 'adm' },
      'municipalidad',
      { municipalidadId: m.municipalidad.id },
      'fotos.cuarentena_max_dias',
      7,
    );
    expect(r.ok).toBe(true);
    const propia = await t.siembra.captura(puntoId, 'en_cuarentena', hace(8), 'cuarentena/m.webp');
    const ajena = await t.siembra.captura(t.puntoId, 'en_cuarentena', hace(8), 'cuarentena/x.webp');
    expect(await t.tarea().correr(AHORA)).toBe(1);
    expect(await t.siembra.existeCaptura(propia)).toBe(false);
    expect(await t.siembra.existeCaptura(ajena)).toBe(true);
  });

  it('respeta su reserva por ventana: dos llamadas en la misma ventana corren la tarea una vez', async () => {
    const t = await preparar();
    await t.siembra.captura(t.puntoId, 'en_cuarentena', hace(CUARENTENA + 2), 'cuarentena/a.webp');
    const app = new Hono().route(
      '/api/cron',
      crearRutaCron({
        secreto: 'secreto-de-prueba-0123456789',
        reloj: t.reloj,
        registro: new RegistroCronEnMemoria(),
        tareas: [t.tarea()],
      }),
    );
    const llamar = () =>
      app.request('/api/cron', {
        method: 'POST',
        headers: { 'X-Cron-Secret': 'secreto-de-prueba-0123456789' },
      });
    const primera = (await (await llamar()).json()) as {
      tareas: { tarea: string; estado: string; cantidad?: number }[];
    };
    expect(primera.tareas).toEqual([{ tarea: 'fotos_conservacion', estado: 'hecha', cantidad: 1 }]);
    await t.siembra.captura(t.puntoId, 'en_cuarentena', hace(CUARENTENA + 2), 'cuarentena/b.webp');
    const segunda = (await (await llamar()).json()) as { tareas: { estado: string }[] };
    expect(segunda.tareas[0]?.estado).toBe('ya_hecha');
    expect(t.auditoria).toHaveLength(1);
  });
});
