import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  AlmacenFotosEnMemoria,
  IdentidadEnMemoria,
  RepositorioOpinionesEnMemoria,
  RepositorioPuntosEnMemoria,
  RepositorioResultadosEnMemoria,
  RepositorioCapturasEnMemoria,
  RepositorioDetectoresEnMemoria,
  RepositorioTemasEnMemoria,
  RepositorioHuellasEnMemoria,
  RepositorioGruposEnMemoria,
  ProveedorClavesEnMemoria,
  RelojFijo,
  crearOrigenPedidoLocal,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  ActorPanel,
  CapturaParaModerar,
  ComentarioParaModerar,
  ComentarioPendiente,
  ElementoColaFotos,
  EntradaAuditoriaNueva,
  GrupoParaDecidir,
  PerfilPanel,
  RepositorioPanel,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { AHORA, MUNICIPALIDAD_ID, OBRA_CUI, PUNTO } from './prueba-apoyo.js';

const DIA_MS = 86_400_000;
const OBRA_ID = PUNTO.obraId;
const CAP_1 = '00000000-0000-4000-8000-000000000201';
const CAP_2 = '00000000-0000-4000-8000-000000000202';
const CAP_3 = '00000000-0000-4000-8000-000000000203';
const CAP_4 = '00000000-0000-4000-8000-000000000204';
const OPINION_1 = '00000000-0000-4000-8000-000000000301';
const GRUPO_1 = '00000000-0000-4000-8000-000000000401';

function hacerPerfil(id: string, rol: PerfilPanel['rol']): PerfilPanel {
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

function preparar(opts?: {
  cola?: ElementoColaFotos[];
  capturas?: Map<string, CapturaParaModerar>;
  comentarios?: ComentarioPendiente[];
  comentariosMod?: Map<string, ComentarioParaModerar>;
  grupos?: Map<string, GrupoParaDecidir>;
  notaRechazoMax?: number;
}) {
  const ahora = () => AHORA;
  const reloj = new RelojFijo(AHORA);
  const identidad = new IdentidadEnMemoria({ ahora, duracionSesionSegundos: 43200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', hacerPerfil('admin', 'administracion')],
    ['mod', hacerPerfil('mod', 'moderacion')],
    ['mod2', hacerPerfil('mod2', 'moderacion')],
    ['lect', hacerPerfil('lect', 'lectura')],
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
  const actoresUsados: ActorPanel[] = [];
  const ordenEventos: string[] = [];

  const capturasMap =
    opts?.capturas ??
    new Map<string, CapturaParaModerar>([
      [
        CAP_1,
        {
          id: CAP_1,
          obraId: OBRA_ID,
          municipalidadId: MUNICIPALIDAD_ID,
          puntoId: PUNTO.id,
          estado: 'revisada',
          objeto: `revisadas/${CAP_1}.webp`,
          revisadaEn: new Date(AHORA.getTime() - DIA_MS),
          notaRechazoMax: opts?.notaRechazoMax ?? 280,
        },
      ],
    ]);

  const comentariosMod =
    opts?.comentariosMod ??
    new Map<string, ComentarioParaModerar>([
      [
        OPINION_1,
        {
          id: OPINION_1,
          obraId: OBRA_ID,
          municipalidadId: MUNICIPALIDAD_ID,
          estadoComentario: 'pendiente',
        },
      ],
    ]);

  const gruposMap =
    opts?.grupos ??
    new Map<string, GrupoParaDecidir>([
      [
        GRUPO_1,
        {
          id: GRUPO_1,
          obraId: OBRA_ID,
          municipalidadId: MUNICIPALIDAD_ID,
          estado: 'separado',
        },
      ],
    ]);

  const almacen = new AlmacenFotosEnMemoria();

  const datos: RepositorioPanel = {
    perfil: async (id) => perfiles.get(id) ?? null,
    actividad: async (id) => actividad.get(id) ?? null,
    registrar: async (id, valor) => {
      actividad.set(id, valor);
    },
    activar: async () => {},
    auditar: async (entrada) => {
      ordenEventos.push(`auditar:${entrada.accion}`);
      auditoria.push(entrada);
    },
    reiniciarDemostracion: async () => 0,
    obras: async () => [{ id: OBRA_ID, nombre: 'Obra prueba' }],
    obra: async () => ({
      obra: { id: OBRA_ID, nombre: 'Obra prueba' },
      diasSinFotos: 14,
      contadores: { fotos: 0, comentarios: 0, preguntas: 0, propuestas: 0 },
      puntos: [],
      grupoAdvertencia: { id: GRUPO_1, cantidad: 20, dia: '2026-12-14' },
    }),
    colaFotos: async (muni, obraId) =>
      muni === MUNICIPALIDAD_ID && obraId === OBRA_ID ? (opts?.cola ?? []) : [],
    capturaParaModerar: async (muni, id) => {
      const cap = capturasMap.get(id);
      return cap && cap.municipalidadId === muni ? cap : null;
    },
    aprobarCaptura: async (actor, id, { objeto }) => {
      actoresUsados.push(actor);
      ordenEventos.push('db:aprobar');
      const cap = capturasMap.get(id);
      if (!cap || cap.estado !== 'revisada') return false;
      capturasMap.set(id, { ...cap, estado: 'aprobada', objeto });
      return true;
    },
    retirarCaptura: async () => false,
    rechazarCaptura: async (actor, id) => {
      actoresUsados.push(actor);
      ordenEventos.push('db:rechazar');
      const cap = capturasMap.get(id);
      if (!cap || cap.estado !== 'revisada') return false;
      capturasMap.set(id, { ...cap, estado: 'rechazada' });
      return true;
    },
    comentariosPendientes: async (muni, obraId) =>
      muni === MUNICIPALIDAD_ID && obraId === OBRA_ID ? (opts?.comentarios ?? []) : [],
    comentarioParaModerar: async (muni, id) => {
      const op = comentariosMod.get(id);
      return op && op.municipalidadId === muni ? op : null;
    },
    decidirComentario: async (actor, id, decision) => {
      actoresUsados.push(actor);
      const op = comentariosMod.get(id);
      if (!op || op.estadoComentario !== 'pendiente') return false;
      comentariosMod.set(id, { ...op, estadoComentario: decision });
      return true;
    },
    grupoParaDecidir: async (muni, id) => {
      const g = gruposMap.get(id);
      return g && g.municipalidadId === muni ? g : null;
    },
    decidirGrupo: async (actor, id, { decision }) => {
      actoresUsados.push(actor);
      const g = gruposMap.get(id);
      if (!g || g.estado !== 'separado') return false;
      gruposMap.set(id, { ...g, estado: decision });
      return true;
    },
    anonimizarAuditoria: async () => 0,
    respuestas: async () => [],
    respuesta: async () => null,
    crearRespuesta: async () => {
      throw new Error('no usado');
    },
    actualizarRespuesta: async () => false,
    publicarRespuesta: async () => false,
    retirarRespuesta: async () => false,
    comentariosAprobados: async () => [],
    capturasAprobadas: async () => [],
    publicarEnIngles: async () => false,
    fijarPublicarEnIngles: async () => {},
    auditoria: async () => [],
    funcionarios: async () => [],
    crearFuncionario: async () => {
      throw new Error('no usado');
    },
    cambiarRol: async () => false,
    darDeBajaFuncionario: async () => false,
  };

  const opiniones = new RepositorioOpinionesEnMemoria();
  const puntos = new RepositorioPuntosEnMemoria([PUNTO]);
  const resultados = new RepositorioResultadosEnMemoria(
    opiniones,
    [PUNTO],
    [{ id: OBRA_ID, cui: OBRA_CUI }],
    reloj,
  );

  const app = crearApp({
    panel: { identidad, reloj, datos, almacen, resultados },
    v1: {
      puntos,
      capturas: new RepositorioCapturasEnMemoria(),
      detectores: new RepositorioDetectoresEnMemoria(),
      temas: new RepositorioTemasEnMemoria(),
      opiniones,
      resultados,
      huellas: new RepositorioHuellasEnMemoria(),
      grupos: new RepositorioGruposEnMemoria(),
      origen: crearOrigenPedidoLocal(),
      claves: new ProveedorClavesEnMemoria(),
      almacen,
      reloj,
    },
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

  return {
    app,
    almacen,
    auditoria,
    capturasMap,
    comentariosMod,
    gruposMap,
    actoresUsados,
    ordenEventos,
    datos,
    opiniones,
    cookieDe,
  };
}

describe('T027 moderación de fotos, comentarios y grupos (FR-007 a FR-010, FR-037, SC-012)', () => {
  it('FR-007: ordena primero por vencer, luego corregidas en servidor y luego más antiguas', async () => {
    const base = {
      puntoId: PUNTO.id,
      puntoNombre: PUNTO.nombrePublico,
      capturaManual: false,
      ubicacionImprecisa: false,
      cuarentenaMaxDias: 14,
      avisoPorVencerDias: 3,
    };
    const cola: ElementoColaFotos[] = [
      // Más nueva, normal (4)
      {
        ...base,
        id: CAP_1,
        objeto: `revisadas/${CAP_1}.webp`,
        capturadaEn: new Date(AHORA.getTime() - 1 * DIA_MS),
        corregidaEnServidor: false,
      },
      // Por vencer (12 días > 11 de corte) y NO corregida (1)
      {
        ...base,
        id: CAP_2,
        objeto: `revisadas/${CAP_2}.webp`,
        capturadaEn: new Date(AHORA.getTime() - 12 * DIA_MS),
        corregidaEnServidor: false,
      },
      // No por vencer, corregida en servidor (2)
      {
        ...base,
        id: CAP_3,
        objeto: `revisadas/${CAP_3}.webp`,
        capturadaEn: new Date(AHORA.getTime() - 2 * DIA_MS),
        corregidaEnServidor: true,
      },
      // No por vencer, normal, más antigua que CAP_1 (3)
      {
        ...base,
        id: CAP_4,
        objeto: `revisadas/${CAP_4}.webp`,
        capturadaEn: new Date(AHORA.getTime() - 5 * DIA_MS),
        corregidaEnServidor: false,
      },
    ];
    const { app, cookieDe } = preparar({ cola });
    const cookie = await cookieDe('lect');
    const r = await app.request(`/api/v1/panel/obras/${OBRA_ID}/fotos`, { headers: { cookie } });
    expect(r.status).toBe(200);
    const items = (await r.json()) as {
      id: string;
      porVencer: boolean;
      borrarDespuesDe: string;
    }[];
    expect(items.map((i) => i.id)).toEqual([CAP_2, CAP_3, CAP_4, CAP_1]);
    expect(items[0]?.porVencer).toBe(true);
    expect(items[1]?.porVencer).toBe(false);
    expect(items[0]?.borrarDespuesDe).toBe(new Date(AHORA.getTime() + 2 * DIA_MS).toISOString());
  });

  it('FR-008 SC-012: rechaza con motivo válido, borra antes de confirmar y no expone la nota interna', async () => {
    const { app, almacen, auditoria, capturasMap, ordenEventos, cookieDe } = preparar();
    await almacen.guardar(`revisadas/${CAP_1}.webp`, new Uint8Array([1, 2, 3]), 'image/webp');
    await almacen.guardar(`cuarentena/${CAP_1}.webp`, new Uint8Array([1, 2, 3]), 'image/webp');
    const borrarOrig = almacen.borrar.bind(almacen);
    vi.spyOn(almacen, 'borrar').mockImplementation(async (objeto) => {
      ordenEventos.push(`borrar:${objeto}`);
      await borrarOrig(objeto);
    });

    const notaSecreta = 'Nota interna confidencial de moderación';
    const cookie = await cookieDe('mod');
    const r = await app.request(`/api/v1/panel/fotos/${CAP_1}/rechazar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ motivo: 'borrosa_o_mal_encuadrada', notaInterna: notaSecreta }),
    });
    expect(r.status).toBe(200);
    const cuerpo = JSON.stringify(await r.json());
    expect(cuerpo).not.toContain(notaSecreta);
    expect(await almacen.existe(`revisadas/${CAP_1}.webp`)).toBe(false);
    expect(await almacen.existe(`cuarentena/${CAP_1}.webp`)).toBe(false);
    expect(capturasMap.get(CAP_1)?.estado).toBe('rechazada');

    const idxBorrar = ordenEventos.indexOf(`borrar:revisadas/${CAP_1}.webp`);
    const idxDb = ordenEventos.indexOf('db:rechazar');
    const idxAudit = ordenEventos.indexOf('auditar:foto.rechazada');
    expect(idxBorrar).toBeGreaterThanOrEqual(0);
    expect(idxDb).toBeGreaterThan(idxBorrar);
    expect(idxAudit).toBeGreaterThan(idxDb);
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]?.motivo).toBe('borrosa_o_mal_encuadrada');
    expect(auditoria[0]?.nota_interna).toBe(notaSecreta);

    // La nota interna tampoco aparece en la respuesta pública del punto.
    const pub = await app.request(`/api/v1/puntos/${PUNTO.codigo}`);
    expect(await pub.text()).not.toContain(notaSecreta);
  });

  it('FR-019 US7-3 (004 D-52): la foto rechazada se borra al rechazarla, sin esperar ningún plazo', async () => {
    const { app, almacen, capturasMap, cookieDe } = preparar();
    await almacen.guardar(`revisadas/${CAP_1}.webp`, new Uint8Array([1, 2, 3]), 'image/webp');
    const r = await app.request(`/api/v1/panel/fotos/${CAP_1}/rechazar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: await cookieDe('mod') },
      body: JSON.stringify({ motivo: 'borrosa_o_mal_encuadrada' }),
    });
    expect(r.status).toBe(200);
    expect(await almacen.existe(`revisadas/${CAP_1}.webp`)).toBe(false);
    expect(capturasMap.get(CAP_1)?.estado).toBe('rechazada');
  });

  it('FR-008 SC-012: si el borrado falla no hay rechazo ni auditoría', async () => {
    const { app, almacen, auditoria, capturasMap, cookieDe } = preparar();
    await almacen.guardar(`revisadas/${CAP_1}.webp`, new Uint8Array([1, 2, 3]), 'image/webp');
    vi.spyOn(almacen, 'borrar').mockRejectedValueOnce(new Error('fallo S3'));

    const cookie = await cookieDe('mod');
    const r = await app.request(`/api/v1/panel/fotos/${CAP_1}/rechazar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ motivo: 'duplicada' }),
    });
    expect(r.status).toBe(422);
    expect(capturasMap.get(CAP_1)?.estado).toBe('revisada');
    expect(auditoria).toHaveLength(0);
  });

  it('FR-008: rechaza motivos fuera de la lista y notas que superan el tope del catálogo', async () => {
    const { app, cookieDe } = preparar({ notaRechazoMax: 10 });
    const cookie = await cookieDe('mod');
    const r1 = await app.request(`/api/v1/panel/fotos/${CAP_1}/rechazar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ motivo: 'inventado' }),
    });
    expect(r1.status).toBe(422);

    const r2 = await app.request(`/api/v1/panel/fotos/${CAP_1}/rechazar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ motivo: 'duplicada', notaInterna: '12345678901' }),
    });
    expect(r2.status).toBe(422);
  });

  it('FR-008 FR-009 FR-037: lectura recibe 403 en aprobar, rechazar, comentar y decidir grupo', async () => {
    const { app, cookieDe } = preparar();
    const cookie = await cookieDe('lect');
    const headers = { 'content-type': 'application/json', cookie };
    expect(
      (await app.request(`/api/v1/panel/fotos/${CAP_1}/aprobar`, { method: 'POST', headers }))
        .status,
    ).toBe(403);
    expect(
      (
        await app.request(`/api/v1/panel/fotos/${CAP_1}/rechazar`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ motivo: 'duplicada' }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/api/v1/panel/comentarios/${OPINION_1}/decidir`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ decision: 'aprobado' }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/api/v1/panel/grupos/${GRUPO_1}/decidir`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ decision: 'reintegrado' }),
        })
      ).status,
    ).toBe(403);
  });

  it('FR-008 FR-010: aprobar mueve el objeto a aprobadas/, audita y la segunda persona recibe 409', async () => {
    const { app, almacen, auditoria, capturasMap, actoresUsados, cookieDe } = preparar();
    await almacen.guardar(`revisadas/${CAP_1}.webp`, new Uint8Array([9, 8, 7]), 'image/webp');
    const c1 = await cookieDe('mod');
    const c2 = await cookieDe('mod2');

    const r1 = await app.request(`/api/v1/panel/fotos/${CAP_1}/aprobar`, {
      method: 'POST',
      headers: { cookie: c1 },
    });
    expect(r1.status).toBe(200);
    expect(capturasMap.get(CAP_1)?.estado).toBe('aprobada');
    expect(await almacen.existe(`aprobadas/${CAP_1}.webp`)).toBe(true);
    expect(await almacen.existe(`revisadas/${CAP_1}.webp`)).toBe(false);
    expect(actoresUsados[0]?.funcionarioId).toBe('mod');
    expect(auditoria.map((a) => a.accion)).toEqual(['foto.aprobada']);

    const r2 = await app.request(`/api/v1/panel/fotos/${CAP_1}/aprobar`, {
      method: 'POST',
      headers: { cookie: c2 },
    });
    expect(r2.status).toBe(409);
    expect(auditoria).toHaveLength(1);
  });

  it('FR-009 FR-010: decidir comentario audita, no lo hace público y la segunda vez responde 409', async () => {
    const { app, auditoria, comentariosMod, opiniones, cookieDe } = preparar();
    await opiniones.registrar({
      puntoId: PUNTO.id,
      obraId: OBRA_ID,
      semana: '2026-12-14',
      calificacion: 4,
      temas: [],
      comentario: 'Comentario privado de prueba',
      comentarioTuvoOcultamiento: false,
      estadoComentario: 'pendiente',
      idAnonimoSemana: 'anon-semana-00000001',
    });
    const cookie = await cookieDe('admin');
    const r1 = await app.request(`/api/v1/panel/comentarios/${OPINION_1}/decidir`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ decision: 'aprobado' }),
    });
    expect(r1.status).toBe(200);
    expect(comentariosMod.get(OPINION_1)?.estadoComentario).toBe('aprobado');
    expect(auditoria[0]?.accion).toBe('comentario.aprobado');

    const r2 = await app.request(`/api/v1/panel/comentarios/${OPINION_1}/decidir`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ decision: 'rechazado' }),
    });
    expect(r2.status).toBe(409);

    const res = await app.request(`/api/v1/obras/${OBRA_CUI}/resultados`);
    expect(await res.text()).not.toContain('Comentario privado de prueba');
  });

  it('FR-037 FR-010: moderacion decide grupo sospechoso, audita y la segunda vez responde 409', async () => {
    const { app, auditoria, gruposMap, cookieDe } = preparar();
    const cookie = await cookieDe('mod');
    const r1 = await app.request(`/api/v1/panel/grupos/${GRUPO_1}/decidir`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ decision: 'mantenido_fuera' }),
    });
    expect(r1.status).toBe(200);
    expect(gruposMap.get(GRUPO_1)?.estado).toBe('mantenido_fuera');
    expect(auditoria[0]?.accion).toBe('grupo.decidido');
    expect(auditoria[0]?.motivo).toBe('mantenido_fuera');

    const r2 = await app.request(`/api/v1/panel/grupos/${GRUPO_1}/decidir`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ decision: 'reintegrado' }),
    });
    expect(r2.status).toBe(409);
  });

  it('FR-007 FR-008: sirve la imagen solo si está revisada y nunca en cuarentena', async () => {
    const capturas = new Map<string, CapturaParaModerar>([
      [
        CAP_1,
        {
          id: CAP_1,
          obraId: OBRA_ID,
          municipalidadId: MUNICIPALIDAD_ID,
          puntoId: PUNTO.id,
          estado: 'revisada',
          objeto: `revisadas/${CAP_1}.webp`,
          revisadaEn: new Date(AHORA.getTime() - DIA_MS),
          notaRechazoMax: 280,
        },
      ],
      [
        CAP_2,
        {
          id: CAP_2,
          obraId: OBRA_ID,
          municipalidadId: MUNICIPALIDAD_ID,
          puntoId: PUNTO.id,
          estado: 'en_cuarentena',
          objeto: `cuarentena/${CAP_2}.webp`,
          revisadaEn: null,
          notaRechazoMax: 280,
        },
      ],
    ]);
    const { app, almacen, cookieDe } = preparar({ capturas });
    await almacen.guardar(`revisadas/${CAP_1}.webp`, new Uint8Array([4, 5, 6]), 'image/webp');
    await almacen.guardar(`cuarentena/${CAP_2}.webp`, new Uint8Array([7, 8, 9]), 'image/webp');
    const cookie = await cookieDe('lect');

    const ok = await app.request(`/api/v1/panel/fotos/${CAP_1}/imagen`, { headers: { cookie } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/webp');
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(new Uint8Array([4, 5, 6]));

    const oculta = await app.request(`/api/v1/panel/fotos/${CAP_2}/imagen`, {
      headers: { cookie },
    });
    expect(oculta.status).toBe(404);
  });

  it('FR-009: lista comentarios pendientes de la obra', async () => {
    const { app, cookieDe } = preparar({
      comentarios: [
        {
          id: OPINION_1,
          puntoId: PUNTO.id,
          puntoNombre: PUNTO.nombrePublico,
          semana: '2026-12-14',
          calificacion: 5,
          comentario: 'Buen avance',
          comentarioTuvoOcultamiento: false,
          creadaEn: AHORA,
        },
      ],
    });
    const cookie = await cookieDe('lect');
    const r = await app.request(`/api/v1/panel/obras/${OBRA_ID}/comentarios`, {
      headers: { cookie },
    });
    expect(r.status).toBe(200);
    const items = (await r.json()) as { id: string; comentario: string }[];
    expect(items).toHaveLength(1);
    expect(items[0]?.comentario).toBe('Buen avance');
  });

  it('FR-010: si aprobar pierde la carrera en BD limpia el objeto nuevo en aprobadas/ y no audita', async () => {
    const { app, almacen, auditoria, datos, cookieDe } = preparar();
    await almacen.guardar(`revisadas/${CAP_1}.webp`, new Uint8Array([1, 2, 3]), 'image/webp');
    vi.spyOn(datos, 'aprobarCaptura').mockResolvedValueOnce(false);

    const cookie = await cookieDe('mod');
    const r = await app.request(`/api/v1/panel/fotos/${CAP_1}/aprobar`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(r.status).toBe(409);
    expect(await almacen.existe(`aprobadas/${CAP_1}.webp`)).toBe(false);
    expect(await almacen.existe(`revisadas/${CAP_1}.webp`)).toBe(true);
    expect(auditoria).toHaveLength(0);
  });
});
