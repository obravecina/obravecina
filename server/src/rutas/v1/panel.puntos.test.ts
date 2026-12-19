import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  RelojFijo,
  RepositorioPropuestasEnMemoria,
  type PropuestaEnMemoria,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';

/** T048 (US5): máximo de puntos, desactivar y reactivar (005 FR-012, FR-022, FR-026, SC-006). */

const OBRA_ID = PUNTO.obraId;
const P1 = '00000000-0000-4000-8000-000000000601';
const ID = (n: number) => `00000000-0000-4000-8000-0000000007${String(n).padStart(2, '0')}`;

function perfil(id: string, rol: PerfilPanel['rol']): PerfilPanel {
  return {
    id,
    nombre: `Persona ${rol}`,
    municipalidadId: MUNICIPALIDAD_ID,
    rol,
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
  };
}

function preparar(activos: number, maximo: number) {
  const reloj = new RelojFijo(AHORA);
  const identidad = new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion')],
    ['mod', perfil('mod', 'moderacion')],
    ['lect', perfil('lect', 'lectura')],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const id of perfiles.keys()) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({ id, correo: `${id}@example.test`, nombre: id, contrasena, codigo });
  }
  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (e: EntradaAuditoriaNueva) => void auditoria.push(e),
  } as unknown as RepositorioPanel;
  const repo = new RepositorioPropuestasEnMemoria(new Map([[OBRA_ID, MUNICIPALIDAD_ID]]), {
    maximoDefecto: maximo,
  });
  for (let i = 0; i < activos; i++)
    repo.sembrarPunto({ id: ID(i), obraId: OBRA_ID, estado: 'activo' });
  repo.sembrarPunto({ id: ID(90), obraId: OBRA_ID, estado: 'inactivo' });
  const propuesta: PropuestaEnMemoria = {
    id: P1,
    obraId: OBRA_ID,
    municipalidadId: MUNICIPALIDAD_ID,
    estado: 'en_revision',
    lat: -12.1,
    lng: -77.03,
    rumbo: 90,
    rumboOrigen: 'mapa',
    inclinacion: null,
    motivoVecino: null,
    capturadaEn: AHORA,
    objeto: null,
    fotoEstado: 'vencida',
    duplicadoPuntoId: null,
    duplicadoPuntoNombre: null,
    duplicadoPropuestaId: null,
    areaRevisar: false,
    areaNoCumple: null,
    motivoRechazo: null,
    puntoId: null,
    ajustada: false,
    decididaPor: null,
    decididaEn: null,
    archivadaEn: null,
    creadaEn: AHORA,
    atrasadaDias: 7,
    notaRechazoMax: 280,
    codigoHash: 'h',
  };
  repo.sembrarPropuesta(propuesta);
  const app = crearApp({
    panel: { identidad, reloj, datos, almacen: new AlmacenFotosEnMemoria(), propuestas: repo },
  });
  async function enviar(id: string, ruta: string, cuerpo?: unknown, metodo = 'POST') {
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    return app.request(`/api/v1/panel${ruta}`, {
      method: metodo,
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }
  return { repo, auditoria, enviar };
}

const codigoDe = async (r: Response) => ((await r.json()) as { codigo: string }).codigo;

describe('T048 límites de puntos (005 US5)', () => {
  it('FR-012: aprobar con la obra en su máximo responde obra_en_maximo y no cambia nada', async () => {
    const t = preparar(3, 3);
    const r = await t.enviar('mod', `/propuestas/${P1}/aprobar`, { nombrePublico: 'Nuevo' });
    expect(r.status).toBe(409);
    expect(await codigoDe(r)).toBe('obra_en_maximo');
    expect(t.repo.propuesta(P1)?.estado).toBe('en_revision');
  });

  it('FR-022: desactivar deja el punto inactivo, conserva todo y queda auditado', async () => {
    const t = preparar(3, 3);
    const r = await t.enviar('mod', `/puntos/${ID(0)}/desactivar`);
    expect(r.status).toBe(204);
    expect(t.repo.estadoDelPunto(ID(0))).toBe('inactivo');
    expect(t.auditoria.at(-1)).toMatchObject({
      accion: 'punto.desactivado',
      elemento_tipo: 'punto',
    });
    // Con lugar libre, ahora sí cabe una aprobación.
    const ok = await t.enviar('mod', `/propuestas/${P1}/aprobar`, { nombrePublico: 'Nuevo' });
    expect(ok.status).toBe(200);
  });

  it('FR-022: reactivar sin cupo da 409 y con cupo pasa', async () => {
    const t = preparar(3, 3);
    const sin = await t.enviar('mod', `/puntos/${ID(90)}/reactivar`);
    expect(sin.status).toBe(409);
    expect(await codigoDe(sin)).toBe('obra_en_maximo');
    expect(t.repo.estadoDelPunto(ID(90))).toBe('inactivo');
    await t.enviar('mod', `/puntos/${ID(0)}/desactivar`);
    const con = await t.enviar('admin', `/puntos/${ID(90)}/reactivar`);
    expect(con.status).toBe(204);
    expect(t.repo.estadoDelPunto(ID(90))).toBe('activo');
    expect(t.auditoria.at(-1)?.accion).toBe('punto.reactivado');
  });

  it('FR-022: lectura no desactiva ni reactiva; un punto que no existe da 404', async () => {
    const t = preparar(3, 5);
    expect((await t.enviar('lect', `/puntos/${ID(0)}/desactivar`)).status).toBe(403);
    expect(t.repo.estadoDelPunto(ID(0))).toBe('activo');
    expect((await t.enviar('mod', `/puntos/${ID(80)}/desactivar`)).status).toBe(404);
  });

  it('FR-026: solo administración cambia el máximo, con valor anterior y nuevo en la auditoría', async () => {
    const t = preparar(3, 5);
    for (const rol of ['mod', 'lect']) {
      const r = await t.enviar(rol, `/obras/${OBRA_ID}/puntos-max-activos`, { valor: 8 }, 'PUT');
      expect(r.status).toBe(403);
      expect(await codigoDe(r)).toBe('sin_permiso');
    }
    const r = await t.enviar('admin', `/obras/${OBRA_ID}/puntos-max-activos`, { valor: 8 }, 'PUT');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ valor: 8, activos: 3 });
    expect(t.auditoria.at(-1)).toMatchObject({
      accion: 'configuracion.cambiada',
      detalle: { clave: 'obra.puntos_max_activos', anterior: 5, nuevo: 8 },
    });
    expect((await t.repo.maximoPuntos(MUNICIPALIDAD_ID, OBRA_ID))?.maximo).toBe(8);
  });

  it('SC-006 FR-026: nunca por debajo de los activos ni fuera del rango', async () => {
    const t = preparar(5, 6);
    const bajo = await t.enviar(
      'admin',
      `/obras/${OBRA_ID}/puntos-max-activos`,
      { valor: 4 },
      'PUT',
    );
    // 4 está en el rango (3 a 30) pero por debajo de los 5 activos.
    expect(bajo.status).toBe(409);
    expect(await codigoDe(bajo)).toBe('maximo_bajo_activos');
    const rango = await t.enviar(
      'admin',
      `/obras/${OBRA_ID}/puntos-max-activos`,
      { valor: 99 },
      'PUT',
    );
    expect(rango.status).toBe(422);
    expect(await codigoDe(rango)).toBe('fuera_de_rango');
    const tipo = await t.enviar(
      'admin',
      `/obras/${OBRA_ID}/puntos-max-activos`,
      { valor: 'x' },
      'PUT',
    );
    expect(tipo.status).toBe(422);
    expect((await t.repo.maximoPuntos(MUNICIPALIDAD_ID, OBRA_ID))?.maximo).toBe(6);
    expect(t.auditoria).toEqual([]);
  });
});
