import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
  RepositorioPropuestasEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioReducidasEnMemoria,
  crearMemoriaWebhooks,
  type PropuestaEnMemoria,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  CapturaParaModerar,
  ColaDeEnvios,
  EntradaAuditoriaNueva,
  PerfilPanel,
  RepositorioPanel,
  RespuestaPanelDatos,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { ReductorImagenesFalso } from '../../publica/reductor-sharp.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';

/**
 * 008 T079: los hechos del panel dejan su evento en la misma acción y avisan a la cola.
 * FR-009 (foto aprobada y punto actualizado), FR-014 (cuerpo público), SC-004 (la entrega no
 * depende de la respuesta del panel).
 */

const OBRA_ID = PUNTO.obraId;
const CUI = 'DEMO-0001';
const CAP = '00000000-0000-4000-8000-000000000a01';
const RESP = '00000000-0000-4000-8000-000000000b01';
const P1 = '00000000-0000-4000-8000-000000000601';
const PUNTO_NUEVO = '00000000-0000-4000-8000-000000000a50';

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

function colaEspia(falla = false) {
  const avisos: (readonly string[])[] = [];
  const cola: ColaDeEnvios = {
    avisar: vi.fn(async (ids: readonly string[]) => {
      avisos.push(ids);
      if (falla) throw new Error('la cola no responde');
    }),
    drenar: async () => 0,
  };
  return { cola, avisos };
}

function montar(opciones: { colaFalla?: boolean; puntoInactivo?: boolean } = {}) {
  const reloj = new RelojFijo(AHORA);
  const identidad = new IdentidadEnMemoria({ ahora: () => AHORA, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', perfil('admin', 'administracion')],
    ['mod', perfil('mod', 'moderacion')],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const id of perfiles.keys()) {
    const codigo = String(randomInt(100000, 1000000));
    codigos.set(id, codigo);
    identidad.registrar({ id, correo: `${id}@example.test`, nombre: id, contrasena, codigo });
  }
  const memoria = crearMemoriaWebhooks({ reloj });
  const { cola, avisos } = colaEspia(opciones.colaFalla);
  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const almacen = new AlmacenFotosEnMemoria();

  const capturas = new Map<string, CapturaParaModerar>();
  const respuestas = new Map<string, RespuestaPanelDatos>();
  const datos = {
    perfil: async (id: string) => perfiles.get(id) ?? null,
    actividad: async (id: string) => actividad.get(id) ?? null,
    registrar: async (id: string, valor: ActividadPanel) => void actividad.set(id, valor),
    activar: async () => {},
    auditar: async (e: EntradaAuditoriaNueva) => void auditoria.push(e),
    capturaParaModerar: async (muni: string, id: string) => {
      const c = capturas.get(id);
      if (!c || c.municipalidadId !== muni) return null;
      // Como la base: una vez aprobada por la función con evento, ya no está `revisada`.
      return memoria.almacen.capturasRevisadas.has(id) ? c : { ...c, estado: 'aprobada' as const };
    },
    colaFotos: async () => [
      {
        id: CAP,
        puntoId: PUNTO.id,
        capturadaEn: new Date('2026-12-14T10:00:00-05:00'),
        capturaManual: false,
        ubicacionImprecisa: false,
        corregidaEnServidor: false,
        objeto: `revisadas/${CAP}.webp`,
      },
    ],
    aprobarCaptura: async () => {
      throw new Error('con eventos no se debe usar aprobarCaptura sin evento');
    },
    respuesta: async (muni: string, id: string) => {
      const r = respuestas.get(id);
      return r && r.municipalidadId === muni ? r : null;
    },
    publicarEnIngles: async () => false,
    publicarRespuesta: async (
      _actor: unknown,
      id: string,
      pub: {
        publicadaEn: Date;
        municipalidadId: string;
        claveIdempotencia: string;
        cuerpoEvento: Record<string, unknown>;
      },
    ) => {
      const r = respuestas.get(id);
      if (!r || r.estado !== 'borrador') return false;
      respuestas.set(id, { ...r, estado: 'publicada', publicadaEn: pub.publicadaEn });
      memoria.almacen.agregarEvento(
        pub.municipalidadId,
        'respuesta.publicada',
        pub.claveIdempotencia,
        pub.cuerpoEvento,
      );
      return true;
    },
  } as unknown as RepositorioPanel;

  const reducidas = new RepositorioReducidasEnMemoria();
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  paginaPublica.sembrarObra(OBRA_ID, CUI, 'activa', {
    obra: { cui: CUI, nombre: 'Obra de demostración', estado: 'activa', municipalidad: 'Muni' },
    ficha: null,
    resultados: {
      obra: { base: 0, pocasOpiniones: true, promedio: null, distribucion: null, temasTop: null },
      puntos: {},
    },
    temas: [],
    puntos: [{ id: PUNTO.id, codigo: PUNTO.codigo, nombre: PUNTO.nombrePublico, estado: 'activo' }],
    fotos: [],
    respuestas: [],
    preguntasFrecuentes: [],
  });
  const punto = { ...PUNTO, ...(opciones.puntoInactivo && { estado: 'inactivo' as const }) };
  const puntos = new RepositorioPuntosEnMemoria([punto]);

  const propuestas = new RepositorioPropuestasEnMemoria(new Map([[OBRA_ID, MUNICIPALIDAD_ID]]), {
    maximoDefecto: 5,
  });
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
  propuestas.sembrarPropuesta(propuesta);

  const app = crearApp({
    panel: {
      identidad,
      reloj,
      datos,
      almacen,
      paginaPublica,
      reducidas,
      reductor: new ReductorImagenesFalso(),
      propuestas,
      puntos,
      eventosHechos: memoria.hechos,
      colaDeEnvios: cola,
    },
  });

  async function enviar(id: string, ruta: string, cuerpo?: unknown) {
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    return app.request(`/api/v1/panel${ruta}`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });
  }

  async function fotoPorAprobar() {
    capturas.set(CAP, {
      id: CAP,
      obraId: OBRA_ID,
      municipalidadId: MUNICIPALIDAD_ID,
      puntoId: PUNTO.id,
      estado: 'revisada',
      objeto: `revisadas/${CAP}.webp`,
      revisadaEn: AHORA,
      notaRechazoMax: 280,
    });
    await almacen.guardar(`revisadas/${CAP}.webp`, new Uint8Array([1, 2, 3]), 'image/webp');
    memoria.almacen.sembrarCapturaRevisada(CAP, MUNICIPALIDAD_ID, PUNTO.id);
  }
  function respuestaPorPublicar() {
    respuestas.set(RESP, {
      id: RESP,
      obraId: OBRA_ID,
      municipalidadId: MUNICIPALIDAD_ID,
      obraCui: CUI,
      textoEs: 'Ya se reparó la vereda.',
      textoEn: null,
      textoEnEstado: 'ausente',
      textoEnAprobadaPor: null,
      estado: 'borrador',
      editada: false,
      publicadaEn: null,
      retiradaEn: null,
      motivoRetiro: null,
      creadaPor: 'mod',
      citaOpinionId: null,
      citaFragmento: null,
      capturaId: null,
      creadaEn: AHORA,
    });
  }
  const eventos = () => [...memoria.almacen.eventos.values()];
  return { app, memoria, avisos, auditoria, fotoPorAprobar, respuestaPorPublicar, eventos, enviar };
}

describe('aprobar una foto (FR-009, FR-014)', () => {
  it('aprueba, deja captura.aprobada con cuerpo público y avisa a la cola con el id del evento', async () => {
    const t = montar();
    await t.fotoPorAprobar();
    const r = await t.enviar('mod', `/fotos/${CAP}/aprobar`);
    expect(r.status).toBe(200);

    expect(t.eventos()).toHaveLength(1);
    const [evento] = t.eventos();
    expect(evento).toMatchObject({
      tipo: 'captura.aprobada',
      clave: `captura:${CAP}:aprobada`,
      municipalidadId: MUNICIPALIDAD_ID,
    });
    expect(evento?.cuerpo).toMatchObject({
      schema_version: 1,
      tipo: 'captura.aprobada',
      cui: CUI,
      punto: { codigo: PUNTO.codigo, nombre_publico: PUNTO.nombrePublico },
      datos: { foto: { fecha: '2026-12-14T15:00:00.000Z' } },
    });
    const foto = (evento?.cuerpo['datos'] as { foto: { reducida: string; completa: string } }).foto;
    expect(foto.reducida).toMatch(/\/api\/v1\/publica\/imagenes\/[A-Za-z0-9_-]{22}-480\.webp$/);
    expect(foto.completa).toMatch(/-1280\.webp$/);
    // Nada de lo privado: ni el objeto del almacén ni el id de la captura.
    expect(JSON.stringify(evento?.cuerpo)).not.toMatch(/aprobadas\/|revisadas\//);

    expect(t.avisos).toEqual([[evento?.id]]);
  });

  it('SC-004: si la cola falla, la aprobación responde bien y el evento queda pendiente', async () => {
    const t = montar({ colaFalla: true });
    await t.fotoPorAprobar();
    const r = await t.enviar('mod', `/fotos/${CAP}/aprobar`);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ id: CAP, estado: 'aprobada' });
    expect(t.eventos()).toHaveLength(1);
    expect(t.eventos()[0]?.expandido).toBe(false);
  });

  it('FR-009: aprobar dos veces no deja dos eventos ni avisa dos veces', async () => {
    const t = montar();
    await t.fotoPorAprobar();
    expect((await t.enviar('mod', `/fotos/${CAP}/aprobar`)).status).toBe(200);
    expect((await t.enviar('mod', `/fotos/${CAP}/aprobar`)).status).toBe(409);
    expect(t.eventos()).toHaveLength(1);
    expect(t.avisos).toHaveLength(1);
  });
});

describe('puntos (FR-009, FR-014)', () => {
  it('aprobar una propuesta crea el punto y emite punto.actualizado con cambio «creado»', async () => {
    const t = montar();
    const r = await t.enviar('mod', `/propuestas/${P1}/aprobar`, {
      nombrePublico: 'Esquina nueva',
    });
    expect(r.status).toBe(200);
    const [evento] = t.eventos();
    expect(evento).toMatchObject({ tipo: 'punto.actualizado' });
    expect(evento?.clave).toMatch(/^punto:[0-9a-f-]{36}:v\d+$/);
    expect(evento?.cuerpo).toMatchObject({
      tipo: 'punto.actualizado',
      cui: CUI,
      punto: { nombre_publico: 'Esquina nueva' },
      datos: { cambio: 'creado', estado: 'activo' },
    });
    expect(t.avisos).toEqual([[evento?.id]]);
  });

  it('desactivar y reactivar emiten «desactivado» y «reactivado»; repetirlo no emite nada', async () => {
    const t = montar();
    expect((await t.enviar('mod', `/puntos/${PUNTO.id}/desactivar`)).status).toBe(204);
    expect(t.eventos().at(-1)?.cuerpo).toMatchObject({
      datos: { cambio: 'desactivado', estado: 'inactivo' },
      punto: { codigo: PUNTO.codigo },
    });
    t.memoria.almacen.puntos.set(PUNTO.id, 'inactivo');

    // El punto de prueba sigue «activo» en el repositorio de puntos: repetir lo que ya está no emite.
    const t2 = montar({ puntoInactivo: true });
    expect((await t2.enviar('mod', `/puntos/${PUNTO.id}/desactivar`)).status).toBe(204);
    expect(t2.eventos()).toHaveLength(0);
    expect((await t2.enviar('mod', `/puntos/${PUNTO.id}/reactivar`)).status).toBe(204);
    expect(t2.eventos().at(-1)?.cuerpo).toMatchObject({
      datos: { cambio: 'reactivado', estado: 'activo' },
    });
    expect(t2.avisos).toHaveLength(1);
  });

  it('SC-004: si la cola falla al cambiar un punto, la respuesta sigue bien', async () => {
    const t = montar({ colaFalla: true });
    expect((await t.enviar('mod', `/puntos/${PUNTO.id}/desactivar`)).status).toBe(204);
    expect(t.eventos()).toHaveLength(1);
  });

  it('un punto que no existe responde 404 y no emite', async () => {
    const t = montar();
    const r = await t.enviar('mod', `/puntos/${PUNTO_NUEVO}/desactivar`);
    expect(r.status).toBe(404);
    expect(t.eventos()).toHaveLength(0);
  });
});

describe('publicar una respuesta (FR-009, FR-014)', () => {
  it('deja respuesta.publicada con el cuerpo del contrato y avisa tras publicar_respuesta', async () => {
    const t = montar();
    t.respuestaPorPublicar();
    const r = await t.enviar('mod', `/respuestas/${RESP}/publicar`, {});
    expect(r.status).toBe(200);
    const [evento] = t.eventos();
    expect(evento).toMatchObject({
      tipo: 'respuesta.publicada',
      clave: `respuesta:${RESP}:publicada`,
    });
    expect(evento?.cuerpo).toMatchObject({
      schema_version: 1,
      tipo: 'respuesta.publicada',
      cui: CUI,
      punto: null,
      datos: { respuesta: { texto: 'Ya se reparó la vereda.', idioma: 'es' } },
    });
    expect(t.avisos).toEqual([[evento?.id]]);
  });

  it('SC-004: si la cola falla, la respuesta se publica igual', async () => {
    const t = montar({ colaFalla: true });
    t.respuestaPorPublicar();
    const r = await t.enviar('mod', `/respuestas/${RESP}/publicar`, {});
    expect(r.status).toBe(200);
    expect(t.eventos()).toHaveLength(1);
  });
});
