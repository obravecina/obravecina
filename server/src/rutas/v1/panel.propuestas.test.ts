import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPropuestasEnMemoria,
  type PropuestaEnMemoria,
} from '@obravecina/adapters-local';
import { desplazar } from '@obravecina/domain';
import type {
  ActividadPanel,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA, AREA_OBRA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';

const DIA_MS = 86_400_000;
const OBRA_ID = PUNTO.obraId;
const P1 = '00000000-0000-4000-8000-000000000501';
const P2 = '00000000-0000-4000-8000-000000000502';
const P3 = '00000000-0000-4000-8000-000000000503';
const PUNTO_ACTIVO = '00000000-0000-4000-8000-000000000511';
const PUNTO_INACTIVO = '00000000-0000-4000-8000-000000000512';

/** 100 m al este de la obra: fuera del área y dentro de la distancia máxima. */
const FUERA = desplazar(PUNTO, 90, 130);
const DENTRO = PUNTO;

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

function propuesta(id: string, cambios: Partial<PropuestaEnMemoria> = {}): PropuestaEnMemoria {
  return {
    id,
    obraId: OBRA_ID,
    municipalidadId: MUNICIPALIDAD_ID,
    estado: 'en_revision',
    lat: FUERA.lat,
    lng: FUERA.lng,
    rumbo: 270,
    rumboOrigen: 'brujula',
    inclinacion: null,
    motivoVecino: 'Se ve todo el avance',
    capturadaEn: new Date(AHORA.getTime() - DIA_MS),
    objeto: `revisadas/${id}.webp`,
    fotoEstado: 'revisada',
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
    creadaEn: new Date(AHORA.getTime() - DIA_MS),
    atrasadaDias: 7,
    notaRechazoMax: 280,
    codigoHash: `hash-${id}`,
    ...cambios,
  };
}

function preparar(propuestas: readonly PropuestaEnMemoria[] = [propuesta(P1)]) {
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
  const eventos: string[] = [];
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (entrada: EntradaAuditoriaNueva) => {
      eventos.push(`auditar:${entrada.accion}`);
      auditoria.push(entrada);
    },
  } as unknown as RepositorioPanel;

  const repo = new RepositorioPropuestasEnMemoria(new Map([[OBRA_ID, MUNICIPALIDAD_ID]]));
  repo.sembrarArea(OBRA_ID, AREA_OBRA, 300);
  repo.sembrarPunto({
    id: PUNTO_ACTIVO,
    obraId: OBRA_ID,
    estado: 'activo',
    codigo: 'K7MPQ2RX',
    nombrePublico: 'Entrada',
    lat: DENTRO.lat,
    lng: DENTRO.lng,
    rumbo: 90,
  });
  repo.sembrarPunto({ id: PUNTO_INACTIVO, obraId: OBRA_ID, estado: 'inactivo' });
  for (const p of propuestas) repo.sembrarPropuesta(p);

  const almacen = new AlmacenFotosEnMemoria();
  const borrar = almacen.borrar.bind(almacen);
  let fallaBorrado = false;
  almacen.borrar = async (objeto: string) => {
    if (fallaBorrado) throw new Error('falla');
    eventos.push(`almacen:borrar:${objeto}`);
    await borrar(objeto);
  };
  const decidir = repo.decidirPropuesta.bind(repo);
  repo.decidirPropuesta = async (actor, id, d) => {
    eventos.push('db:decidir');
    return decidir(actor, id, d);
  };

  // 007 FR-010: la página pública de la obra; aprobar una propuesta o cambiar un punto la regenera.
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  paginaPublica.sembrarObra(OBRA_ID, 'DEMO-0001', 'activa', {
    obra: { cui: 'DEMO-0001', nombre: 'Obra', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  });
  paginaPublica.sembrarPunto(PUNTO_ACTIVO, OBRA_ID);
  const app = crearApp({
    panel: { identidad, reloj, datos, almacen, propuestas: repo, paginaPublica },
  });
  async function cookieDe(id: string) {
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    expect(r.status).toBe(200);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }
  async function enviar(id: string, ruta: string, cuerpo?: unknown, metodo = 'POST') {
    const cookie = await cookieDe(id);
    return app.request(`/api/v1/panel${ruta}`, {
      method: metodo,
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }
  return {
    repo,
    paginaPublica,
    almacen,
    auditoria,
    eventos,
    enviar,
    fallarBorrado: () => (fallaBorrado = true),
  };
}

describe('T036 decisiones de propuestas de punto (005 US3)', () => {
  it('FR-006: aprobar crea el punto activo con QR y la captura revisada', async () => {
    const t = preparar();
    await t.almacen.guardar(`revisadas/${P1}.webp`, new Uint8Array([1]), 'image/webp');
    const r = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina norte',
    });
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { estado: string; puntoId: string; capturaId: string };
    expect(cuerpo.estado).toBe('aprobada');
    expect(t.repo.estadoDelPunto(cuerpo.puntoId)).toBe('activo');
    const ctx = await t.repo.contextoObra(MUNICIPALIDAD_ID, OBRA_ID);
    const nuevo = ctx?.puntos.find((p) => p.id === cuerpo.puntoId);
    expect(nuevo?.codigo).toMatch(/^[2-9A-HJKMNP-TV-Z]{8}$/);
    expect(nuevo?.nombrePublico).toBe('Esquina norte');
    const [captura] = t.repo.capturasCreadas();
    expect(captura).toMatchObject({
      id: cuerpo.capturaId,
      puntoId: cuerpo.puntoId,
      propuestaId: P1,
      objeto: `revisadas/${P1}.webp`,
    });
    expect(t.repo.propuesta(P1)?.estado).toBe('aprobada');
  });

  it('FR-007: ajustar dentro de la obra da 422 y un ajuste válido queda como ajustada', async () => {
    const t = preparar();
    const dentro = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina',
      ajuste: { lat: DENTRO.lat, lng: DENTRO.lng },
    });
    expect(dentro.status).toBe(422);
    expect(((await dentro.json()) as { codigo: string }).codigo).toBe('dentro_de_la_obra');
    const lejos = desplazar(PUNTO, 90, 5000);
    const demasiado = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina',
      ajuste: { lat: lejos.lat, lng: lejos.lng },
    });
    expect(demasiado.status).toBe(422);
    expect(((await demasiado.json()) as { codigo: string }).codigo).toBe('demasiado_lejos');
    expect(t.repo.propuesta(P1)?.estado).toBe('en_revision');

    const cerca = desplazar(PUNTO, 90, 80);
    const ok = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina',
      ajuste: { lat: cerca.lat, lng: cerca.lng, rumbo: 180 },
    });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { estado: string }).estado).toBe('ajustada');
    expect(t.repo.propuesta(P1)).toMatchObject({ ajustada: true, rumbo: 180 });
    expect(t.auditoria.at(-1)?.accion).toBe('propuesta.ajustada');
  });

  it('FR-018: el nombre público pasa por el filtro de datos personales (D-42)', async () => {
    const t = preparar();
    const r = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina llamar al 987654321',
    });
    expect(r.status).toBe(200);
    const { puntoId } = (await r.json()) as { puntoId: string };
    const ctx = await t.repo.contextoObra(MUNICIPALIDAD_ID, OBRA_ID);
    const nombre = ctx?.puntos.find((p) => p.id === puntoId)?.nombrePublico ?? '';
    expect(nombre).not.toContain('987654321');
    const vacio = await preparar().enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: '   ',
    });
    expect(vacio.status).toBe(422);
    const largo = preparar();
    const r2 = await largo.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'x'.repeat(61),
    });
    expect(r2.status).toBe(422);
    expect(((await r2.json()) as { codigo: string }).codigo).toBe('nombre_invalido');
  });

  it('FR-008: fusionar no crea punto y la foto entra a la moderación del punto elegido', async () => {
    const t = preparar();
    const antes = (await t.repo.contextoObra(MUNICIPALIDAD_ID, OBRA_ID))?.puntos.length;
    const r = await t.enviar('mod', `/propuestas/${P1}/fusionar`, { puntoId: PUNTO_ACTIVO });
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { estado: string; puntoId: string; capturaId: string };
    expect(cuerpo).toMatchObject({ estado: 'fusionada', puntoId: PUNTO_ACTIVO });
    expect((await t.repo.contextoObra(MUNICIPALIDAD_ID, OBRA_ID))?.puntos.length).toBe(antes);
    expect(t.repo.capturasCreadas()[0]).toMatchObject({ puntoId: PUNTO_ACTIVO, propuestaId: P1 });
    const inactivo = preparar();
    const r2 = await inactivo.enviar('mod', `/propuestas/${P1}/fusionar`, {
      puntoId: PUNTO_INACTIVO,
    });
    expect(r2.status).toBe(409);
    expect(((await r2.json()) as { codigo: string }).codigo).toBe('punto_inactivo');
  });

  it('FR-023: fusionar con una propuesta pendiente parecida da 409', async () => {
    const t = preparar([propuesta(P1, { duplicadoPropuestaId: P2 }), propuesta(P2)]);
    const r = await t.enviar('mod', `/propuestas/${P1}/fusionar`, { puntoId: PUNTO_ACTIVO });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { codigo: string }).codigo).toBe('decidir_duplicado_primero');
    expect(t.repo.propuesta(P1)?.estado).toBe('en_revision');
  });

  it('FR-009: rechazar borra el objeto antes de confirmar y deja la auditoría', async () => {
    const t = preparar();
    await t.almacen.guardar(`revisadas/${P1}.webp`, new Uint8Array([1]), 'image/webp');
    const r = await t.enviar('mod', `/propuestas/${P1}/rechazar`, {
      motivo: 'lugar_privado',
      nota: 'es una casa',
    });
    expect(r.status).toBe(200);
    expect(t.eventos).toEqual([
      `almacen:borrar:revisadas/${P1}.webp`,
      'db:decidir',
      'auditar:propuesta.rechazada',
    ]);
    expect(t.repo.propuesta(P1)).toMatchObject({
      estado: 'rechazada',
      motivoRechazo: 'lugar_privado',
    });
    expect(t.auditoria[0]).toMatchObject({ motivo: 'lugar_privado', nota_interna: 'es una casa' });
  });

  it('FR-009: si el borrado falla no hay cambio de estado ni auditoría', async () => {
    const t = preparar();
    t.fallarBorrado();
    const r = await t.enviar('mod', `/propuestas/${P1}/rechazar`, { motivo: 'otro' });
    expect(r.status).toBe(422);
    expect(t.repo.propuesta(P1)?.estado).toBe('en_revision');
    expect(t.auditoria).toEqual([]);
  });

  it('FR-006: una segunda decisión da 409 ya_decidida', async () => {
    const t = preparar();
    expect((await t.enviar('mod', `/propuestas/${P1}/rechazar`, { motivo: 'otro' })).status).toBe(
      200,
    );
    const otra = await t.enviar('admin', `/propuestas/${P1}/aprobar`, { nombrePublico: 'Otro' });
    expect(otra.status).toBe(409);
    expect(((await otra.json()) as { codigo: string }).codigo).toBe('ya_decidida');
  });

  it('FR-006: lectura no decide; moderación y administración sí', async () => {
    const t = preparar();
    for (const ruta of ['aprobar', 'fusionar', 'rechazar']) {
      const r = await t.enviar('lect', `/propuestas/${P1}/${ruta}`, {
        nombrePublico: 'x',
        puntoId: PUNTO_ACTIVO,
        motivo: 'otro',
      });
      expect(r.status).toBe(403);
      expect(((await r.json()) as { codigo: string }).codigo).toBe('sin_permiso');
    }
    expect(t.repo.propuesta(P1)?.estado).toBe('en_revision');
    const lista = await t.enviar('lect', `/obras/${OBRA_ID}/propuestas`, undefined, 'GET');
    expect(lista.status).toBe(200);
  });

  it('FR-015: cada decisión queda en la auditoría sin ubicación ni motivo del vecino', async () => {
    const t = preparar([propuesta(P1), propuesta(P2), propuesta(P3)]);
    await t.enviar('mod', `/propuestas/${P1}/aprobar`, { nombrePublico: 'Esquina' });
    await t.enviar('mod', `/propuestas/${P2}/fusionar`, { puntoId: PUNTO_ACTIVO });
    await t.enviar('mod', `/propuestas/${P3}/rechazar`, { motivo: 'otro' });
    expect(t.auditoria.map((a) => a.accion)).toEqual([
      'propuesta.aprobada',
      'propuesta.fusionada',
      'propuesta.rechazada',
    ]);
    const texto = JSON.stringify(t.auditoria);
    expect(texto).not.toContain('Se ve todo el avance');
    expect(texto).not.toContain(String(FUERA.lat));
    for (const a of t.auditoria) expect(a.elemento_tipo).toBe('propuesta');
  });

  it('FR-024: con el área cambiada, la cola recalcula la marca y no rechaza sola', async () => {
    const t = preparar([
      propuesta(P1, { areaRevisar: true, lat: DENTRO.lat, lng: DENTRO.lng }),
      propuesta(P2, { areaRevisar: true }),
    ]);
    const r = await t.enviar('mod', `/obras/${OBRA_ID}/propuestas`, undefined, 'GET');
    expect(r.status).toBe(200);
    const cola = (await r.json()) as {
      maximo: number;
      puntosActivos: { id: string }[];
      propuestas: {
        id: string;
        areaNoCumple?: string;
        motivoSugerido?: string;
        fotoUrl?: string;
      }[];
    };
    const p1 = cola.propuestas.find((p) => p.id === P1);
    const p2 = cola.propuestas.find((p) => p.id === P2);
    expect(p1).toMatchObject({ areaNoCumple: 'dentro', motivoSugerido: 'lugar_no_seguro' });
    expect(p2?.areaNoCumple).toBeUndefined();
    expect(cola.propuestas).toHaveLength(2);
    expect(cola.puntosActivos.map((p) => p.id)).toEqual([PUNTO_ACTIVO]);
    // La marca quedó guardada y la propuesta sigue en revisión.
    expect(t.repo.propuesta(P1)).toMatchObject({
      estado: 'en_revision',
      areaNoCumple: 'dentro',
      areaRevisar: false,
    });
  });

  it('FR-007: la cola ordena por vencer, luego atrasadas, luego antigüedad', async () => {
    const t = preparar([
      propuesta(P1, { creadaEn: new Date(AHORA.getTime() - 1 * DIA_MS) }),
      propuesta(P2, { creadaEn: new Date(AHORA.getTime() - 9 * DIA_MS) }),
      propuesta(P3, {
        creadaEn: new Date(AHORA.getTime() - 3 * DIA_MS),
        capturadaEn: new Date(AHORA.getTime() - 12 * DIA_MS),
      }),
    ]);
    const r = await t.enviar('lect', `/obras/${OBRA_ID}/propuestas`, undefined, 'GET');
    const cola = (await r.json()) as { propuestas: { id: string; atrasada: boolean }[] };
    expect(cola.propuestas.map((p) => p.id)).toEqual([P3, P2, P1]);
    expect(cola.propuestas.find((p) => p.id === P2)?.atrasada).toBe(true);
  });
});

describe('007 FR-010: la página pública se actualiza en la misma acción', () => {
  it('FR-010: aprobar una propuesta de punto y desactivar o reactivar un punto suben la versión', async () => {
    const t = preparar();
    const version = async () => (await t.paginaPublica.leer('DEMO-0001'))?.version;
    await t.almacen.guardar(`revisadas/${P1}.webp`, new Uint8Array([1]), 'image/webp');
    const r = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina norte',
    });
    expect(r.status).toBe(200);
    expect(await version()).toBe(1);

    expect((await t.enviar('mod', `/puntos/${PUNTO_ACTIVO}/desactivar`)).status).toBe(204);
    expect(await version()).toBe(2);
    expect((await t.enviar('mod', `/puntos/${PUNTO_ACTIVO}/reactivar`)).status).toBe(204);
    expect(await version()).toBe(3);
  });

  it('FR-010: si la regeneración falla, la acción queda hecha y la fila queda sucia', async () => {
    const t = preparar();
    await t.paginaPublica.guardar(OBRA_ID, 'DEMO-0001', {} as never, null);
    t.paginaPublica.entradaInstantanea = async () => {
      throw new Error('base caída');
    };
    const r = await t.enviar('mod', `/puntos/${PUNTO_ACTIVO}/desactivar`);
    expect(r.status).toBe(204);
    expect(t.repo.estadoDelPunto(PUNTO_ACTIVO)).toBe('inactivo');
    expect(await t.paginaPublica.leer('DEMO-0001')).toMatchObject({ version: 1, sucia: true });
  });
});
