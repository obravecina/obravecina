import { randomInt, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  IdentidadEnMemoria,
  RelojFijo,
  RepositorioPaginaPublicaEnMemoria,
} from '@obravecina/adapters-local';
import type {
  ActividadPanel,
  CambiosRespuestaPanel,
  EntradaAuditoriaNueva,
  LlmProvider,
  PedidoLlm,
  PerfilPanel,
  RepositorioPanel,
  RespuestaPanelDatos,
} from '@obravecina/ports';
import { crearApp } from '../../app.js';
import { regenerarInstantanea } from '../../publica/regenerar.js';
import { AHORA, MUNICIPALIDAD_ID, PUNTO } from './prueba-apoyo.js';

/**
 * T042 (US5): respuestas «nos dijeron, hicimos» (FR-012, FR-013, FR-014, FR-028, FR-029, FR-030,
 * FR-036, SC-013). Un borrador no escribe en `eventos_salida`; publicar escribe exactamente una
 * fila `respuesta.publicada` y su auditoría; editar y retirar no escriben otra.
 */

const MUNI_B = '00000000-0000-4000-8000-000000000002';
const OBRA = PUNTO.obraId;
const OBRA_B = '00000000-0000-4000-8000-000000000200';
const COMENTARIO_ID = '00000000-0000-4000-8000-000000000801';
const CAPTURA_ID = '00000000-0000-4000-8000-000000000901';
const TEXTO_COMENTARIO = 'Hay mucho polvo en la calle por las tardes';

interface EventoSalida {
  readonly municipalidadId: string;
  readonly tipo: 'respuesta.publicada';
  readonly claveIdempotencia: string;
  readonly cuerpo: Readonly<Record<string, unknown>>;
}

function hacerPerfil(
  id: string,
  rol: PerfilPanel['rol'],
  extra?: Partial<PerfilPanel>,
): PerfilPanel {
  return {
    id,
    nombre: `Persona ${id}`,
    municipalidadId: MUNICIPALIDAD_ID,
    rol,
    estado: 'activo',
    cuentaDemo: false,
    municipioDemo: false,
    funcionarioPrueba: false,
    maxHoras: 12,
    inactividadMin: 30,
    conservacionAnios: 5,
    ...extra,
  };
}

async function preparar() {
  const reloj = new RelojFijo(AHORA);
  const ahora = () => reloj.ahora();
  const identidad = new IdentidadEnMemoria({ ahora, duracionSesionSegundos: 43_200 });
  const perfiles = new Map<string, PerfilPanel>([
    ['admin', hacerPerfil('admin', 'administracion')],
    ['mod', hacerPerfil('mod', 'moderacion')],
    ['lect', hacerPerfil('lect', 'lectura')],
    [
      'demo',
      hacerPerfil('demo', 'moderacion', {
        cuentaDemo: true,
        municipioDemo: true,
      }),
    ],
    ['admin-b', hacerPerfil('admin-b', 'administracion', { municipalidadId: MUNI_B })],
  ]);
  const contrasena = randomUUID();
  const codigos = new Map<string, string>();
  for (const [id, p] of perfiles) {
    if (p.cuentaDemo) {
      identidad.registrar({
        id,
        correo: `${id}@example.test`,
        nombre: p.nombre,
        contrasena: randomUUID(),
        demostracion: true,
      });
    } else {
      const codigo = String(randomInt(100_000, 1_000_000));
      codigos.set(id, codigo);
      identidad.registrar({
        id,
        correo: `${id}@example.test`,
        nombre: p.nombre,
        contrasena,
        codigo,
      });
    }
  }

  const actividad = new Map<string, ActividadPanel>();
  const auditoria: EntradaAuditoriaNueva[] = [];
  const eventos: EventoSalida[] = [];
  const respuestas = new Map<string, RespuestaPanelDatos>();
  let inglesActivo = false;
  const obraDe = new Map<string, string>([
    [OBRA, MUNICIPALIDAD_ID],
    [OBRA_B, MUNI_B],
  ]);

  const datos: RepositorioPanel = {
    perfil: async (id) => perfiles.get(id) ?? null,
    actividad: async (id) => actividad.get(id) ?? null,
    registrar: async (id, valor) => {
      actividad.set(id, valor);
    },
    activar: async () => {},
    auditar: async (e) => {
      auditoria.push(e);
    },
    reiniciarDemostracion: async () => 0,
    obras: async () => [],
    obra: async (muni, obraId) =>
      obraDe.get(obraId) === muni
        ? {
            obra: { id: obraId, nombre: 'Obra de prueba' },
            diasSinFotos: 14,
            contadores: { fotos: 0, comentarios: 0, preguntas: 0, propuestas: 0 },
            puntos: [],
            grupoAdvertencia: null,
          }
        : null,
    colaFotos: async () => [],
    capturaParaModerar: async () => null,
    aprobarCaptura: async () => false,
    rechazarCaptura: async () => false,
    retirarCaptura: async () => false,
    comentariosPendientes: async () => [],
    comentarioParaModerar: async () => null,
    decidirComentario: async () => false,
    grupoParaDecidir: async () => null,
    decidirGrupo: async () => false,
    anonimizarAuditoria: async () => 0,
    auditoria: async () => [],
    funcionarios: async () => [],
    crearFuncionario: async () => {
      throw new Error('no usado');
    },
    cambiarRol: async () => false,
    darDeBajaFuncionario: async () => false,
    respuestas: async (muni, obraId, soloPublicadas) =>
      [...respuestas.values()].filter(
        (r) =>
          r.municipalidadId === muni &&
          r.obraId === obraId &&
          (!soloPublicadas || r.estado === 'publicada'),
      ),
    respuesta: async (muni, id) => {
      const r = respuestas.get(id);
      return r && r.municipalidadId === muni ? r : null;
    },
    crearRespuesta: async (_actor, nueva) => {
      const fila: RespuestaPanelDatos = {
        id: nueva.id,
        obraId: nueva.obraId,
        municipalidadId: obraDe.get(nueva.obraId) ?? '',
        obraCui: 'DEMO-0001',
        textoEs: nueva.textoEs,
        textoEn: null,
        textoEnEstado: 'ausente',
        textoEnAprobadaPor: null,
        estado: 'borrador',
        editada: false,
        publicadaEn: null,
        retiradaEn: null,
        motivoRetiro: null,
        creadaPor: nueva.creadaPor,
        citaOpinionId: nueva.citaOpinionId,
        citaFragmento: nueva.citaFragmento,
        capturaId: nueva.capturaId,
        creadaEn: nueva.creadaEn,
      };
      respuestas.set(nueva.id, fila);
      return fila;
    },
    actualizarRespuesta: async (_actor, id, cambios: CambiosRespuestaPanel, esperados) => {
      const r = respuestas.get(id);
      if (!r || !esperados.includes(r.estado)) return false;
      respuestas.set(id, {
        ...r,
        ...(cambios.textoEs !== undefined && { textoEs: cambios.textoEs }),
        ...(cambios.textoEn !== undefined && { textoEn: cambios.textoEn }),
        ...(cambios.textoEnEstado !== undefined && { textoEnEstado: cambios.textoEnEstado }),
        ...(cambios.textoEnAprobadaPor !== undefined && {
          textoEnAprobadaPor: cambios.textoEnAprobadaPor,
        }),
        ...(cambios.editada !== undefined && { editada: cambios.editada }),
        ...(cambios.citaOpinionId !== undefined && { citaOpinionId: cambios.citaOpinionId }),
        ...(cambios.citaFragmento !== undefined && { citaFragmento: cambios.citaFragmento }),
        ...(cambios.capturaId !== undefined && { capturaId: cambios.capturaId }),
      });
      return true;
    },
    publicarRespuesta: async (_actor, id, pub) => {
      const r = respuestas.get(id);
      if (!r || r.estado !== 'borrador') return false;
      if (eventos.some((e) => e.claveIdempotencia === pub.claveIdempotencia)) return false;
      respuestas.set(id, {
        ...r,
        estado: 'publicada',
        publicadaEn: pub.publicadaEn,
        ...(pub.aprobarInglesPor && {
          textoEnEstado: 'aprobada' as const,
          textoEnAprobadaPor: pub.aprobarInglesPor,
        }),
      });
      eventos.push({
        municipalidadId: pub.municipalidadId,
        tipo: 'respuesta.publicada',
        claveIdempotencia: pub.claveIdempotencia,
        cuerpo: pub.cuerpoEvento,
      });
      return true;
    },
    retirarRespuesta: async (_actor, id, retiro) => {
      const r = respuestas.get(id);
      if (!r || r.estado !== 'publicada') return false;
      respuestas.set(id, {
        ...r,
        estado: 'retirada',
        retiradaEn: retiro.retiradaEn,
        motivoRetiro: retiro.motivo,
      });
      return true;
    },
    comentariosAprobados: async (muni, obraId) =>
      obraDe.get(obraId) === muni ? [{ id: COMENTARIO_ID, comentario: TEXTO_COMENTARIO }] : [],
    capturasAprobadas: async (muni, obraId) =>
      obraDe.get(obraId) === muni ? [{ id: CAPTURA_ID, puntoNombre: 'Entrada de prueba' }] : [],
    publicarEnIngles: async () => inglesActivo,
    fijarPublicarEnIngles: async (_muni, valor) => {
      inglesActivo = valor;
    },
  };

  const pedidosLlm: PedidoLlm[] = [];
  const llm: LlmProvider = {
    completar: async (pedido) => {
      pedidosLlm.push(pedido);
      return {
        texto: 'The street is now watered twice a day.',
        tokensEntrada: 10,
        tokensSalida: 8,
        modelo: pedido.modelo,
      };
    },
  };

  // 007 FR-010: la página pública de la obra; cada acción sobre respuestas la regenera.
  const paginaPublica = new RepositorioPaginaPublicaEnMemoria();
  paginaPublica.sembrarObra(OBRA, 'DEMO-0001', 'activa', {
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
  const app = crearApp({
    panel: {
      identidad,
      reloj,
      datos,
      paginaPublica,
      traductor: { llm, modelo: 'modelo-de-prueba' },
    },
  });
  const versionPublica = async () => (await paginaPublica.leer('DEMO-0001'))?.version;
  await regenerarInstantanea({ paginaPublica, reloj }, OBRA);

  async function cookieDe(id: string): Promise<string> {
    if (id === 'demo') {
      const r = await app.request('/api/v1/panel/sesion/demostracion', { method: 'POST' });
      expect(r.status).toBe(200);
      return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    }
    const r = await app.request('/api/v1/panel/sesion', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ correo: `${id}@example.test`, contrasena, codigo: codigos.get(id) }),
    });
    expect(r.status).toBe(200);
    return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  }

  const llamar = async (
    cookie: string,
    metodo: string,
    ruta: string,
    cuerpo?: unknown,
  ): Promise<Response> =>
    app.request(`/api/v1/panel${ruta}`, {
      method: metodo,
      headers: { cookie, 'content-type': 'application/json' },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
    });

  async function crearBorrador(cookie: string, extra: Record<string, unknown> = {}) {
    const r = await llamar(cookie, 'POST', `/obras/${OBRA}/respuestas`, {
      textoEs: 'Nos dijeron que había polvo; ahora se riega la calle dos veces al día.',
      ...extra,
    });
    expect(r.status).toBe(201);
    return (await r.json()) as { id: string };
  }

  return {
    llamar,
    cookieDe,
    crearBorrador,
    auditoria,
    eventos,
    respuestas,
    pedidosLlm,
    versionPublica,
    paginaPublica,
  };
}

describe('T042 borrador (FR-012, FR-036, SC-013)', () => {
  it('FR-012 FR-036 SC-013: un borrador no es público, no escribe en eventos_salida y no llama a la IA', async () => {
    const { llamar, cookieDe, crearBorrador, eventos, auditoria, pedidosLlm } = await preparar();
    const mod = await cookieDe('mod');
    const lect = await cookieDe('lect');
    const { id } = await crearBorrador(mod);

    expect(eventos).toHaveLength(0);
    expect(pedidosLlm).toHaveLength(0);
    expect(auditoria.some((a) => a.accion === 'respuesta.publicada')).toBe(false);

    // Lectura solo ve las publicadas: el borrador no aparece.
    const rLect = await llamar(lect, 'GET', `/obras/${OBRA}/respuestas`);
    expect(rLect.status).toBe(200);
    expect(((await rLect.json()) as { respuestas: unknown[] }).respuestas).toEqual([]);

    // Moderación sí lo ve.
    const rMod = await llamar(mod, 'GET', `/obras/${OBRA}/respuestas`);
    const lista = (await rMod.json()) as { respuestas: { id: string; estado: string }[] };
    expect(lista.respuestas.map((r) => [r.id, r.estado])).toEqual([[id, 'borrador']]);
  });

  it('FR-012: lectura no guarda, publica, edita ni retira (403)', async () => {
    const { llamar, cookieDe, crearBorrador, eventos } = await preparar();
    const lect = await cookieDe('lect');
    const mod = await cookieDe('mod');
    const { id } = await crearBorrador(mod);

    const intentos: [string, string, unknown?][] = [
      ['POST', `/obras/${OBRA}/respuestas`, { textoEs: 'Hola' }],
      ['PATCH', `/respuestas/${id}`, { textoEs: 'Otro' }],
      ['POST', `/respuestas/${id}/traducir`],
      ['POST', `/respuestas/${id}/aprobar-ingles`],
      ['POST', `/respuestas/${id}/publicar`, {}],
      ['POST', `/respuestas/${id}/retirar`, { motivo: 'Error' }],
    ];
    for (const [metodo, ruta, cuerpo] of intentos) {
      const r = await llamar(lect, metodo, ruta, cuerpo);
      expect(r.status, `${metodo} ${ruta}`).toBe(403);
    }
    expect(eventos).toHaveLength(0);
  });

  it('FR-012: el texto vacío o más largo que el tope del catálogo se rechaza', async () => {
    const { llamar, cookieDe } = await preparar();
    const mod = await cookieDe('mod');
    const vacio = await llamar(mod, 'POST', `/obras/${OBRA}/respuestas`, { textoEs: '   ' });
    expect(vacio.status).toBe(422);
    const largo = await llamar(mod, 'POST', `/obras/${OBRA}/respuestas`, {
      textoEs: 'a'.repeat(1001),
    });
    expect(largo.status).toBe(422);
    expect(((await largo.json()) as { codigo: string }).codigo).toBe('texto_muy_largo');
  });

  it('FR-016: la obra de otra municipalidad responde 404', async () => {
    const { llamar, cookieDe } = await preparar();
    const adminB = await cookieDe('admin-b');
    const r = await llamar(adminB, 'POST', `/obras/${OBRA}/respuestas`, { textoEs: 'Hola' });
    expect(r.status).toBe(404);
    const lista = await llamar(adminB, 'GET', `/obras/${OBRA}/respuestas`);
    expect(lista.status).toBe(404);
  });

  it('FR-012: la cita debe ser un fragmento de un comentario aprobado de la misma obra y la foto una captura aprobada', async () => {
    const { llamar, cookieDe, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const mala = await llamar(mod, 'POST', `/obras/${OBRA}/respuestas`, {
      textoEs: 'Respuesta',
      citaOpinionId: '00000000-0000-4000-8000-0000000008ff',
      citaFragmento: 'mucho polvo',
    });
    expect(mala.status).toBe(422);
    expect(((await mala.json()) as { codigo: string }).codigo).toBe('cita_invalida');

    const ajena = await llamar(mod, 'POST', `/obras/${OBRA}/respuestas`, {
      textoEs: 'Respuesta',
      citaOpinionId: COMENTARIO_ID,
      citaFragmento: 'texto que el vecino nunca escribió',
    });
    expect(ajena.status).toBe(422);

    const fotoMala = await llamar(mod, 'POST', `/obras/${OBRA}/respuestas`, {
      textoEs: 'Respuesta',
      capturaId: '00000000-0000-4000-8000-0000000009ff',
    });
    expect(fotoMala.status).toBe(422);
    expect(((await fotoMala.json()) as { codigo: string }).codigo).toBe('captura_invalida');

    const buena = await llamar(mod, 'POST', `/obras/${OBRA}/respuestas`, {
      textoEs: 'Respuesta',
      citaOpinionId: COMENTARIO_ID,
      citaFragmento: 'mucho polvo',
      capturaId: CAPTURA_ID,
    });
    expect(buena.status).toBe(201);
    const cuerpo = (await buena.json()) as Record<string, unknown>;
    expect(cuerpo).not.toHaveProperty('creadaPor');
    expect([...respuestas.values()][0]).toMatchObject({
      citaOpinionId: COMENTARIO_ID,
      citaFragmento: 'mucho polvo',
      capturaId: CAPTURA_ID,
    });
  });
});

describe('T042 publicar, editar y retirar (FR-012, FR-013, FR-014, FR-036, SC-013)', () => {
  it('FR-012 FR-014 FR-036 SC-013: publicar escribe exactamente un respuesta.publicada y su auditoría', async () => {
    const { llamar, cookieDe, crearBorrador, eventos, auditoria } = await preparar();
    const mod = await cookieDe('mod');
    const { id } = await crearBorrador(mod);

    const r = await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    expect(r.status).toBe(200);
    expect(((await r.json()) as { estado: string }).estado).toBe('publicada');

    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      municipalidadId: MUNICIPALIDAD_ID,
      tipo: 'respuesta.publicada',
      claveIdempotencia: `respuesta:${id}:publicada`,
    });
    expect(eventos[0]?.cuerpo).toMatchObject({
      schema_version: 1,
      respuesta_id: id,
      obra_cui: 'DEMO-0001',
    });
    expect(JSON.stringify(eventos[0]?.cuerpo)).not.toMatch(/mod|Persona|creada_por/);

    expect(auditoria.filter((a) => a.accion === 'respuesta.publicada')).toEqual([
      expect.objectContaining({
        elemento_tipo: 'respuesta',
        elemento_id: id,
        persona_id: 'mod',
        detalle: expect.objectContaining({ obraId: OBRA }) as unknown,
      }),
    ]);

    // Publicar otra vez no escribe otro evento (409).
    const otra = await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    expect(otra.status).toBe(409);
    expect(eventos).toHaveLength(1);
  });

  it('FR-012: administración también publica, y la sesión de demostración también (FR-025)', async () => {
    const { llamar, cookieDe, crearBorrador, eventos } = await preparar();
    for (const quien of ['admin', 'demo']) {
      const cookie = await cookieDe(quien);
      const { id } = await crearBorrador(cookie);
      const r = await llamar(cookie, 'POST', `/respuestas/${id}/publicar`, {});
      expect(r.status, quien).toBe(200);
    }
    expect(eventos).toHaveLength(2);
  });

  it('FR-013 FR-014 FR-036: editar una publicada la marca editada, guarda la versión anterior en la auditoría y no escribe otro evento', async () => {
    const { llamar, cookieDe, crearBorrador, eventos, auditoria, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const { id } = await crearBorrador(mod, { textoEs: 'Versión uno' });
    await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    const publicadaEn = respuestas.get(id)?.publicadaEn;

    const r = await llamar(mod, 'PATCH', `/respuestas/${id}`, { textoEs: 'Versión dos' });
    expect(r.status).toBe(200);
    const cuerpo = (await r.json()) as { editada: boolean; textoEs: string; estado: string };
    expect(cuerpo).toMatchObject({ editada: true, textoEs: 'Versión dos', estado: 'publicada' });

    expect(eventos).toHaveLength(1);
    expect(respuestas.get(id)?.publicadaEn).toEqual(publicadaEn);
    const edicion = auditoria.find((a) => a.accion === 'respuesta.editada');
    expect(edicion).toMatchObject({
      elemento_tipo: 'respuesta',
      elemento_id: id,
      detalle: { obraId: OBRA, anteriorEs: 'Versión uno', anteriorEn: null },
    });
  });

  it('FR-012: editar un borrador no audita ni marca editada, y una retirada ya no se edita (409)', async () => {
    const { llamar, cookieDe, crearBorrador, auditoria, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const { id } = await crearBorrador(mod);
    const r = await llamar(mod, 'PATCH', `/respuestas/${id}`, { textoEs: 'Mejor texto' });
    expect(r.status).toBe(200);
    expect(respuestas.get(id)?.editada).toBe(false);
    expect(auditoria).toHaveLength(0);

    await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    await llamar(mod, 'POST', `/respuestas/${id}/retirar`, { motivo: 'Dato incorrecto' });
    const tarde = await llamar(mod, 'PATCH', `/respuestas/${id}`, { textoEs: 'Otra vez' });
    expect(tarde.status).toBe(409);
  });

  it('FR-012 FR-014 FR-036: retirar exige motivo, se audita y no escribe otro evento; retirada no vuelve atrás', async () => {
    const { llamar, cookieDe, crearBorrador, eventos, auditoria, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const { id } = await crearBorrador(mod);

    const sinPublicar = await llamar(mod, 'POST', `/respuestas/${id}/retirar`, { motivo: 'X' });
    expect(sinPublicar.status).toBe(409);

    await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    const sinMotivo = await llamar(mod, 'POST', `/respuestas/${id}/retirar`, { motivo: '  ' });
    expect(sinMotivo.status).toBe(422);
    const largo = await llamar(mod, 'POST', `/respuestas/${id}/retirar`, {
      motivo: 'a'.repeat(281),
    });
    expect(largo.status).toBe(422);

    const r = await llamar(mod, 'POST', `/respuestas/${id}/retirar`, { motivo: 'Dato incorrecto' });
    expect(r.status).toBe(200);
    expect(respuestas.get(id)).toMatchObject({
      estado: 'retirada',
      motivoRetiro: 'Dato incorrecto',
    });
    expect(eventos).toHaveLength(1);
    expect(auditoria.find((a) => a.accion === 'respuesta.retirada')).toMatchObject({
      elemento_tipo: 'respuesta',
      elemento_id: id,
      motivo: 'Dato incorrecto',
    });

    const publicar = await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    expect(publicar.status).toBe(409);
    expect(eventos).toHaveLength(1);
  });
});

describe('T042 versión en inglés (FR-028, FR-029, FR-030)', () => {
  it('FR-028: solo administración cambia la opción de inglés, y queda en la auditoría', async () => {
    const { llamar, cookieDe, auditoria } = await preparar();
    const mod = await cookieDe('mod');
    const admin = await cookieDe('admin');
    const denegado = await llamar(mod, 'PATCH', '/configuracion/ingles', { activo: true });
    expect(denegado.status).toBe(403);
    const invalido = await llamar(admin, 'PATCH', '/configuracion/ingles', { activo: 'si' });
    expect(invalido.status).toBe(422);
    const ok = await llamar(admin, 'PATCH', '/configuracion/ingles', { activo: true });
    expect(ok.status).toBe(200);
    expect(auditoria.at(-1)).toMatchObject({
      accion: 'configuracion.ingles_cambiado',
      elemento_tipo: 'configuracion',
      elemento_id: MUNICIPALIDAD_ID,
      detalle: { activo: true },
    });
    const lista = await llamar(mod, 'GET', `/obras/${OBRA}/respuestas`);
    expect(((await lista.json()) as { publicarEnIngles: boolean }).publicarEnIngles).toBe(true);
  });

  it('FR-029: con la opción apagada no se pide traducción; con ella, la IA propone y no se aprueba sola', async () => {
    const { llamar, cookieDe, crearBorrador, pedidosLlm, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const admin = await cookieDe('admin');
    const { id } = await crearBorrador(mod);

    const apagada = await llamar(mod, 'POST', `/respuestas/${id}/traducir`);
    expect(apagada.status).toBe(422);
    expect(((await apagada.json()) as { codigo: string }).codigo).toBe('ingles_desactivado');
    expect(pedidosLlm).toHaveLength(0);

    await llamar(admin, 'PATCH', '/configuracion/ingles', { activo: true });
    const r = await llamar(mod, 'POST', `/respuestas/${id}/traducir`);
    expect(r.status).toBe(200);
    expect(pedidosLlm).toHaveLength(1);
    // El texto del vecino va aparte de las instrucciones (principio IV).
    expect(pedidosLlm[0]?.datos).toEqual([respuestas.get(id)?.textoEs]);
    expect(pedidosLlm[0]?.modelo).toBe('modelo-de-prueba');
    expect(respuestas.get(id)).toMatchObject({
      textoEnEstado: 'propuesta',
      textoEn: 'The street is now watered twice a day.',
      textoEnAprobadaPor: null,
    });
  });

  it('FR-029: publicar el inglés sin propuesta se rechaza, y el inglés solo entra al cuerpo si estaba aprobado', async () => {
    const { llamar, cookieDe, crearBorrador, eventos, auditoria, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const admin = await cookieDe('admin');
    await llamar(admin, 'PATCH', '/configuracion/ingles', { activo: true });

    // Sin aprobar: el cuerpo lleva solo el español.
    const a = await crearBorrador(mod);
    await llamar(mod, 'POST', `/respuestas/${a.id}/traducir`);
    const sinAprobar = await llamar(mod, 'POST', `/respuestas/${a.id}/publicar`, {});
    expect(sinAprobar.status).toBe(200);
    expect(eventos[0]?.cuerpo).not.toHaveProperty('texto_en');
    expect(respuestas.get(a.id)?.textoEnEstado).toBe('propuesta');

    // Pedir aprobar sin propuesta: 422 y sin evento.
    const b = await crearBorrador(mod);
    const sinPropuesta = await llamar(mod, 'POST', `/respuestas/${b.id}/publicar`, {
      aprobarIngles: true,
    });
    expect(sinPropuesta.status).toBe(422);
    expect(((await sinPropuesta.json()) as { codigo: string }).codigo).toBe(
      'ingles_sin_aprobacion',
    );
    expect(eventos).toHaveLength(1);
    expect(respuestas.get(b.id)?.estado).toBe('borrador');

    // Con propuesta y aprobación en la misma acción: el inglés entra al cuerpo y se audita.
    await llamar(mod, 'POST', `/respuestas/${b.id}/traducir`);
    const ok = await llamar(mod, 'POST', `/respuestas/${b.id}/publicar`, { aprobarIngles: true });
    expect(ok.status).toBe(200);
    expect(eventos).toHaveLength(2);
    expect(eventos[1]?.cuerpo).toMatchObject({
      texto_en: 'The street is now watered twice a day.',
    });
    expect(respuestas.get(b.id)).toMatchObject({
      textoEnEstado: 'aprobada',
      textoEnAprobadaPor: 'mod',
    });
    expect(
      auditoria.some((x) => x.accion === 'respuesta.ingles_aprobado' && x.elemento_id === b.id),
    ).toBe(true);
  });

  it('FR-029 FR-030: tras editar el español de una publicada, el inglés vuelve a ausente y se aprueba de nuevo sin otro evento', async () => {
    const { llamar, cookieDe, crearBorrador, eventos, respuestas, auditoria } = await preparar();
    const mod = await cookieDe('mod');
    const admin = await cookieDe('admin');
    await llamar(admin, 'PATCH', '/configuracion/ingles', { activo: true });
    const { id } = await crearBorrador(mod);
    await llamar(mod, 'POST', `/respuestas/${id}/traducir`);
    await llamar(mod, 'POST', `/respuestas/${id}/publicar`, { aprobarIngles: true });
    expect(respuestas.get(id)?.textoEnEstado).toBe('aprobada');

    await llamar(mod, 'PATCH', `/respuestas/${id}`, { textoEs: 'Texto corregido en español' });
    expect(respuestas.get(id)).toMatchObject({ textoEnEstado: 'ausente', textoEn: null });

    // Aprobar sin propuesta se rechaza.
    const sin = await llamar(mod, 'POST', `/respuestas/${id}/aprobar-ingles`);
    expect(sin.status).toBe(422);

    await llamar(mod, 'POST', `/respuestas/${id}/traducir`);
    const ok = await llamar(mod, 'POST', `/respuestas/${id}/aprobar-ingles`);
    expect(ok.status).toBe(200);
    expect(respuestas.get(id)?.textoEnEstado).toBe('aprobada');
    expect(eventos).toHaveLength(1);
    expect(auditoria.filter((a) => a.accion === 'respuesta.ingles_aprobado')).toHaveLength(2);
  });
});

describe('007 FR-010: la página pública se actualiza en la misma acción', () => {
  it('FR-010: publicar, editar, aprobar el inglés y retirar suben la versión de la instantánea', async () => {
    const { llamar, cookieDe, crearBorrador, versionPublica } = await preparar();
    const mod = await cookieDe('mod');
    const admin = await cookieDe('admin');
    await llamar(admin, 'PATCH', '/configuracion/ingles', { activo: true });
    const { id } = await crearBorrador(mod);
    // Un borrador no es público: no cambia la página.
    expect(await versionPublica()).toBe(1);

    await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    expect(await versionPublica()).toBe(2);

    await llamar(mod, 'PATCH', `/respuestas/${id}`, { textoEs: 'Texto corregido en español' });
    expect(await versionPublica()).toBe(3);

    await llamar(mod, 'POST', `/respuestas/${id}/traducir`);
    await llamar(mod, 'POST', `/respuestas/${id}/aprobar-ingles`);
    expect(await versionPublica()).toBe(4);

    const r = await llamar(mod, 'POST', `/respuestas/${id}/retirar`, { motivo: 'Error de dedo' });
    expect(r.status).toBe(200);
    expect(await versionPublica()).toBe(5);
  });

  it('FR-010: si la regeneración falla, la acción igual queda hecha y la fila queda sucia', async () => {
    const { llamar, cookieDe, crearBorrador, paginaPublica, respuestas } = await preparar();
    const mod = await cookieDe('mod');
    const { id } = await crearBorrador(mod);
    paginaPublica.entradaInstantanea = async () => {
      throw new Error('base caída');
    };
    const r = await llamar(mod, 'POST', `/respuestas/${id}/publicar`, {});
    expect(r.status).toBe(200);
    expect(respuestas.get(id)?.estado).toBe('publicada');
    const fila = await paginaPublica.leer('DEMO-0001');
    expect(fila).toMatchObject({ version: 1, sucia: true });
  });
});
