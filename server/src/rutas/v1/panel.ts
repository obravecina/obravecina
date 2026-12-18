import { Hono } from 'hono';
import {
  esMotivoRechazo,
  esRolPanel,
  numeroVigente,
  puedeAdministrar,
  puedeConsultarAuditoria,
  puedeDecidirGrupo,
  puedeModerar,
  puedePublicarResultado,
} from '@obravecina/domain';
import type { Rect } from '@obravecina/edge-blur';
import type {
  ActorPanel,
  AlmacenFotos,
  IdentidadFuncionarios,
  OrigenPedido,
  PerfilPanel,
  Reloj,
  RepositorioPanel,
  RepositorioResultados,
  RepositorioTemas,
  SesionFuncionario,
  TipoFoto,
  VistaObra,
} from '@obravecina/ports';
import {
  cabecerasPanel,
  cookiePanel,
  exigirSegundoFactor,
  vencePanel,
  type VariablesPanel,
} from '../../middleware/segundo-factor.js';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';
import { esUuid } from './validacion.js';

const DIA_MS = 86_400_000;

export interface OpcionesPanel {
  readonly datos: RepositorioPanel;
  readonly identidad: IdentidadFuncionarios;
  readonly reloj: Reloj;
  readonly almacen?: AlmacenFotos;
  readonly origen?: OrigenPedido;
  readonly resultados?: RepositorioResultados;
  readonly temas?: RepositorioTemas;
}

function anonimizarEn(ahora: Date, actor: PerfilPanel): string {
  const fin = new Date(ahora);
  fin.setUTCFullYear(
    fin.getUTCFullYear() +
      numeroVigente('auditoria.conservacion_anios', { municipalidad: actor.conservacionAnios }),
  );
  return fin.toISOString();
}

function actorActual(perfil: PerfilPanel, sesion: SesionFuncionario): ActorPanel {
  return {
    funcionarioId: perfil.id,
    ...(sesion.credencial && { credencial: sesion.credencial }),
  };
}

function tipoDesdeObjeto(objeto: string): TipoFoto {
  return /\.jpe?g$/i.test(objeto) ? 'image/jpeg' : 'image/webp';
}

function validarZonasExtra(raw: unknown): readonly Rect[] | undefined | null {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return null;
  const zonas: Rect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const { x, y, ancho, alto } = item as Record<string, unknown>;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof ancho !== 'number' ||
      typeof alto !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(ancho) ||
      !Number.isFinite(alto) ||
      x < 0 ||
      y < 0 ||
      ancho <= 0 ||
      alto <= 0
    ) {
      return null;
    }
    zonas.push({ x, y, ancho, alto });
  }
  return zonas;
}

async function aplicarZonasExtra(
  bytes: Uint8Array,
  zonas: readonly Rect[],
  tipo: TipoFoto,
): Promise<{ archivo: Uint8Array; tipo: TipoFoto }> {
  const [{ difuminar }, { LienzoSharp, rgbaDesdeBytes }] = await Promise.all([
    import('@obravecina/edge-blur'),
    import('../../difuminado/lienzo-sharp.js'),
  ]);
  const imagen = await rgbaDesdeBytes(bytes);
  const lienzo = new LienzoSharp();
  difuminar(imagen, zonas, lienzo, {
    margenPct: numeroVigente('difuminado.margen_pct'),
    ladoMaxPx: numeroVigente('difuminado.lado_max_px'),
    pesoObjetivoKb: numeroVigente('difuminado.peso_objetivo_kb'),
    umbralCaras: numeroVigente('difuminado.umbral_caras'),
    umbralPlacas: numeroVigente('difuminado.umbral_placas'),
  });
  const formato = tipo === 'image/jpeg' ? 'jpeg' : 'webp';
  const archivo = await lienzo.codificar(imagen, formato, 0.8);
  return { archivo, tipo };
}

function publica(p: PerfilPanel, s: SesionFuncionario, ahora: Date) {
  const vence = Math.min(s.venceEn.getTime(), vencePanel(p, s.inicio));
  const minutos = numeroVigente('panel.sesion_inactividad_min', {
    municipalidad: p.inactividadMin,
  });
  return {
    funcionarioId: p.id,
    municipalidadId: p.municipalidadId,
    rol: p.rol,
    demostracion: s.demostracion,
    funcionarioPrueba: p.funcionarioPrueba,
    venceEn: new Date(vence).toISOString(),
    inactivaEn: new Date(Math.min(vence, ahora.getTime() + minutos * 60000)).toISOString(),
  };
}

export function crearRutasPanel(opciones: OpcionesPanel) {
  const { identidad, datos, reloj } = opciones;
  const app = new Hono<VariablesPanel>();
  app.use('*', sinRegistroDeCuerpo());
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (c.req.method !== 'GET' && c.req.header('Sec-Fetch-Site') === 'cross-site')
      return problema(c, 403, 'prohibido', 'Forbidden');
    await next();
  });

  app.post('/sesion/demostracion', async (c) => {
    const noDisponible = () => problema(c, 404, 'demo_no_disponible', 'Not Found');
    const inicio = await identidad.entrarComoDemostracion();
    if (inicio.tipo !== 'sesion') return noDisponible();
    const { cookie, sesion } = inicio;
    let entregada = false;
    try {
      const p = await datos.perfil(sesion.funcionarioId);
      if (
        !p ||
        !esRolPanel(p.rol) ||
        p.estado !== 'activo' ||
        !p.cuentaDemo ||
        !p.municipioDemo ||
        p.funcionarioPrueba ||
        !sesion.demostracion ||
        !cookie
      )
        return noDisponible();
      const ahora = reloj.ahora();
      const vista = publica(p, sesion, ahora);
      const segundos = Math.floor((Date.parse(vista.venceEn) - ahora.getTime()) / 1000);
      if (segundos <= 0) return noDisponible();
      await datos.registrar(p.id, { inicio: sesion.inicio, ultimoUso: ahora });
      cookiePanel(c, cookie, segundos);
      entregada = true;
      return c.json(vista);
    } finally {
      if (!entregada) await identidad.cerrarSesion(new Headers({ cookie }));
    }
  });

  app.post('/sesion', async (c) => {
    const fallo = () => problema(c, 401, 'credenciales_invalidas', 'Unauthorized');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json') return fallo();
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object') return fallo();
    const { correo, contrasena, codigo, recuperacion } = cuerpo as Record<string, unknown>;
    if (
      typeof correo !== 'string' ||
      !correo.trim() ||
      typeof contrasena !== 'string' ||
      !contrasena ||
      (codigo !== undefined && (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo))) ||
      (recuperacion !== undefined &&
        (codigo !== undefined || typeof recuperacion !== 'string' || !recuperacion))
    )
      return fallo();
    const ip = opciones.origen?.ipCliente({ cabeceras: c.req.raw.headers });
    const navegador = c.req.header('user-agent');
    const origen = { ...(ip && { ip }), ...(navegador && { navegador }) };
    const inicio = await identidad.iniciarSesion(
      correo.trim(),
      contrasena,
      codigo,
      origen,
      recuperacion,
    );
    if (inicio.tipo === 'rechazado') return fallo();
    if (inicio.tipo === 'segundo_factor') return c.json({ paso: 'codigo' }, 202);
    let { cookie, sesion } = inicio;
    let codigos: readonly string[] | undefined;
    let entregada = false;
    try {
      const p = await datos.perfil(sesion.funcionarioId);
      if (!p || !esRolPanel(p.rol) || p.estado === 'de_baja' || p.cuentaDemo || sesion.demostracion)
        return fallo();
      if (!sesion.segundoFactor) {
        if (!identidad.configurarFactor || recuperacion !== undefined) return fallo();
        const alta = await identidad.configurarFactor(cookie, contrasena, codigo, origen);
        if (alta.tipo === 'rechazado') return fallo();
        if (alta.tipo === 'configurar')
          return c.json({ paso: 'configurar', secreto: alta.secreto }, 202);
        ({ cookie, sesion, codigos } = alta);
      }
      const ahora = reloj.ahora();
      const vista = publica(p, sesion, ahora);
      const segundos = Math.floor((Date.parse(vista.venceEn) - ahora.getTime()) / 1000);
      if (
        !cookie ||
        !sesion.segundoFactor ||
        sesion.funcionarioId !== p.id ||
        sesion.demostracion ||
        segundos <= 0
      )
        return fallo();
      if (codigo === undefined && recuperacion === undefined) return fallo();
      if (p.estado === 'invitado') await datos.activar(p.id);
      await datos.registrar(p.id, { inicio: sesion.inicio, ultimoUso: ahora });
      cookiePanel(c, cookie, segundos);
      entregada = true;
      return c.json({ ...vista, ...(codigos && { codigos }) });
    } finally {
      if (!entregada) await identidad.cerrarSesion(new Headers({ cookie }));
    }
  });
  app.delete('/sesion', async (c) => {
    await identidad.cerrarSesion(cabecerasPanel(c));
    cookiePanel(c, '', 0);
    return c.body(null, 204);
  });

  app.use('*', exigirSegundoFactor(opciones));
  app.get('/sesion', (c) => c.json(publica(c.get('perfil'), c.get('sesion'), reloj.ahora())));
  app.get('/obras', async (c) => {
    const actor = c.get('perfil');
    return c.json(await datos.obras(actor.municipalidadId));
  });
  app.get('/obras/:obraId', async (c) => {
    const actor = c.get('perfil');
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    const info = await datos.obra(actor.municipalidadId, obraId);
    if (!info) return problema(c, 404, 'no_encontrado', 'Not Found');
    const dias = numeroVigente('panel.punto_sin_fotos_dias', {
      municipalidad: info.diasSinFotos,
    });
    const corte = reloj.ahora().getTime() - dias * DIA_MS;
    const puntosSinFotos = info.puntos
      .filter((p) => p.ultimaFoto === null || p.ultimaFoto.getTime() < corte)
      .map((p) => ({
        puntoId: p.id,
        ...(p.nombre && { nombre: p.nombre }),
        ultimaFoto: p.ultimaFoto ? p.ultimaFoto.toISOString() : null,
      }));
    const resultado = await opciones.resultados?.porObra(obraId);
    const temasLista = await opciones.temas?.activosDe(actor.municipalidadId);
    const mapaTemas = new Map((temasLista ?? []).map((t) => [t.id, t]));
    const visible =
      resultado !== undefined &&
      puedePublicarResultado(resultado.base) &&
      !resultado.pocasOpiniones;
    const vista: VistaObra = {
      obra: info.obra,
      base: resultado?.base ?? 0,
      pocasOpiniones: !visible,
      promedio: visible ? resultado.promedio : null,
      distribucion: visible ? resultado.distribucion : null,
      temasTop:
        visible && resultado.temasTop
          ? resultado.temasTop.map((item) => {
              const tema = mapaTemas.get(item.temaId);
              return {
                temaId: item.temaId,
                cantidad: item.cantidad,
                ...(tema && { textoEs: tema.textoEs, textoEn: tema.textoEn }),
              };
            })
          : null,
      tendencia: (resultado?.tendencia ?? []).map((s) =>
        puedePublicarResultado(s.base) && !s.pocasOpiniones
          ? s
          : { ...s, pocasOpiniones: true, promedio: null },
      ),
      contadores: info.contadores,
      puntosSinFotos,
      grupoAdvertencia: info.grupoAdvertencia,
    };
    return c.json(vista);
  });
  app.get('/obras/:obraId/fotos', async (c) => {
    const actor = c.get('perfil');
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    const ahora = reloj.ahora().getTime();
    const elementos = await datos.colaFotos(actor.municipalidadId, obraId);
    const ordenados = elementos
      .map((item) => {
        const cuarentenaDias = numeroVigente('fotos.cuarentena_max_dias', {
          municipalidad: item.cuarentenaMaxDias,
        });
        const avisoDias = numeroVigente('fotos.aviso_por_vencer_dias', {
          municipalidad: item.avisoPorVencerDias,
        });
        const borrarMs = item.capturadaEn.getTime() + cuarentenaDias * DIA_MS;
        const porVencer = borrarMs - ahora <= avisoDias * DIA_MS;
        return {
          id: item.id,
          puntoId: item.puntoId,
          ...(item.puntoNombre && { puntoNombre: item.puntoNombre }),
          capturadaEn: item.capturadaEn.toISOString(),
          capturadaMs: item.capturadaEn.getTime(),
          capturaManual: item.capturaManual,
          ubicacionImprecisa: item.ubicacionImprecisa,
          corregidaEnServidor: item.corregidaEnServidor,
          porVencer,
          borrarDespuesDe: new Date(borrarMs).toISOString(),
        };
      })
      .sort((a, b) => {
        if (a.porVencer !== b.porVencer) return a.porVencer ? -1 : 1;
        if (a.corregidaEnServidor !== b.corregidaEnServidor) return a.corregidaEnServidor ? -1 : 1;
        if (a.capturadaMs !== b.capturadaMs) return a.capturadaMs - b.capturadaMs;
        return a.id.localeCompare(b.id);
      })
      .map((item) => ({
        id: item.id,
        puntoId: item.puntoId,
        ...(item.puntoNombre && { puntoNombre: item.puntoNombre }),
        capturadaEn: item.capturadaEn,
        capturaManual: item.capturaManual,
        ubicacionImprecisa: item.ubicacionImprecisa,
        corregidaEnServidor: item.corregidaEnServidor,
        porVencer: item.porVencer,
        borrarDespuesDe: item.borrarDespuesDe,
      }));
    return c.json(ordenados);
  });

  app.get('/fotos/:capturaId/imagen', async (c) => {
    const actor = c.get('perfil');
    const capturaId = c.req.param('capturaId');
    if (!esUuid(capturaId) || !opciones.almacen)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const cap = await datos.capturaParaModerar(actor.municipalidadId, capturaId);
    if (!cap || cap.estado !== 'revisada' || cap.revisadaEn === null)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const bytes = await opciones.almacen.leer(cap.objeto);
    if (!bytes) return problema(c, 404, 'no_encontrado', 'Not Found');
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: { 'Content-Type': tipoDesdeObjeto(cap.objeto), 'Cache-Control': 'no-store' },
    });
  });

  app.post('/fotos/:capturaId/aprobar', async (c) => {
    const actor = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeModerar(actor.rol)) return problema(c, 403, 'prohibido', 'Forbidden');
    const capturaId = c.req.param('capturaId');
    if (!esUuid(capturaId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    let zonasExtra: readonly Rect[] | undefined;
    if (c.req.header('content-type')?.split(';')[0] === 'application/json') {
      const cuerpo: unknown = await c.req.json().catch(() => null);
      if (cuerpo !== null && typeof cuerpo === 'object') {
        const validadas = validarZonasExtra((cuerpo as Record<string, unknown>)['zonasExtra']);
        if (validadas === null) return problema(c, 422, 'zonas_invalidas', 'Unprocessable Entity');
        zonasExtra = validadas;
      }
    }
    const cap = await datos.capturaParaModerar(actor.municipalidadId, capturaId);
    if (!cap) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (cap.estado !== 'revisada') return problema(c, 409, 'ya_moderado', 'Conflict');
    if (!opciones.almacen) return problema(c, 422, 'almacen_no_disponible', 'Unprocessable Entity');
    const bytes = await opciones.almacen.leer(cap.objeto);
    if (!bytes) return problema(c, 422, 'archivo_no_encontrado', 'Unprocessable Entity');

    const tipoOrig = tipoDesdeObjeto(cap.objeto);
    let archivo = bytes;
    let tipo = tipoOrig;
    if (zonasExtra && zonasExtra.length > 0) {
      try {
        ({ archivo, tipo } = await aplicarZonasExtra(bytes, zonasExtra, tipoOrig));
      } catch {
        return problema(c, 422, 'error_difuminado', 'Unprocessable Entity');
      }
    }
    const ext = tipo === 'image/jpeg' ? 'jpg' : 'webp';
    const nuevoObjeto = `aprobadas/${capturaId}.${ext}`;
    await opciones.almacen.guardar(nuevoObjeto, archivo, tipo);

    const ahora = reloj.ahora();
    const ok = await datos.aprobarCaptura(actorActual(actor, sesion), capturaId, {
      objeto: nuevoObjeto,
      moderadaEn: ahora,
    });
    if (!ok) {
      if (nuevoObjeto !== cap.objeto) {
        await opciones.almacen.borrar(nuevoObjeto).catch(() => {});
      }
      return problema(c, 409, 'ya_moderado', 'Conflict');
    }
    if (cap.objeto !== nuevoObjeto) {
      await opciones.almacen.borrar(cap.objeto).catch(() => {});
    }
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'foto.aprobada',
      elemento_tipo: 'foto',
      elemento_id: capturaId,
      detalle: {
        obraId: cap.obraId,
        ...(zonasExtra && zonasExtra.length > 0 && { zonasExtra: zonasExtra.length }),
      },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.json({ id: capturaId, estado: 'aprobada', objeto: nuevoObjeto });
  });

  app.post('/fotos/:capturaId/rechazar', async (c) => {
    const actor = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeModerar(actor.rol)) return problema(c, 403, 'prohibido', 'Forbidden');
    const capturaId = c.req.param('capturaId');
    if (!esUuid(capturaId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const { motivo, notaInterna } = cuerpo as Record<string, unknown>;
    if (typeof motivo !== 'string' || !esMotivoRechazo(motivo))
      return problema(c, 422, 'motivo_invalido', 'Unprocessable Entity');
    if (notaInterna !== undefined && notaInterna !== null && typeof notaInterna !== 'string')
      return problema(c, 422, 'nota_invalida', 'Unprocessable Entity');

    const cap = await datos.capturaParaModerar(actor.municipalidadId, capturaId);
    if (!cap) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (cap.estado !== 'revisada') return problema(c, 409, 'ya_moderado', 'Conflict');

    const nota = typeof notaInterna === 'string' && notaInterna.length > 0 ? notaInterna : null;
    const maxNota = numeroVigente('panel.nota_rechazo_max_caracteres', {
      municipalidad: cap.notaRechazoMax,
    });
    if (nota !== null && nota.length > maxNota)
      return problema(c, 422, 'nota_muy_larga', 'Unprocessable Entity');

    if (!opciones.almacen) return problema(c, 422, 'almacen_no_disponible', 'Unprocessable Entity');
    // FR-008 / D-52: borrar el objeto (y cualquier resto en cuarentena/revisadas) antes de confirmar.
    const porBorrar = new Set<string>([cap.objeto]);
    if (cap.objeto.startsWith('revisadas/')) {
      porBorrar.add(`cuarentena/${cap.objeto.slice('revisadas/'.length)}`);
    } else if (cap.objeto.startsWith('cuarentena/')) {
      porBorrar.add(`revisadas/${cap.objeto.slice('cuarentena/'.length)}`);
    }
    try {
      for (const obj of porBorrar) {
        await opciones.almacen.borrar(obj);
      }
    } catch {
      return problema(c, 422, 'error_borrado', 'Unprocessable Entity');
    }

    const ahora = reloj.ahora();
    const ok = await datos.rechazarCaptura(actorActual(actor, sesion), capturaId, {
      motivo,
      notaInterna: nota,
      moderadaEn: ahora,
    });
    if (!ok) return problema(c, 409, 'ya_moderado', 'Conflict');

    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'foto.rechazada',
      elemento_tipo: 'foto',
      elemento_id: capturaId,
      motivo,
      nota_interna: nota,
      detalle: { obraId: cap.obraId },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.json({ id: capturaId, estado: 'rechazada', motivo });
  });

  app.get('/obras/:obraId/comentarios', async (c) => {
    const actor = c.get('perfil');
    const obraId = c.req.param('obraId');
    if (!esUuid(obraId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    const items = await datos.comentariosPendientes(actor.municipalidadId, obraId);
    return c.json(
      items.map((item) => ({
        id: item.id,
        puntoId: item.puntoId,
        ...(item.puntoNombre && { puntoNombre: item.puntoNombre }),
        semana: item.semana,
        calificacion: item.calificacion,
        comentario: item.comentario,
        comentarioTuvoOcultamiento: item.comentarioTuvoOcultamiento,
        creadaEn: item.creadaEn.toISOString(),
      })),
    );
  });

  app.post('/comentarios/:opinionId/decidir', async (c) => {
    const actor = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeModerar(actor.rol)) return problema(c, 403, 'prohibido', 'Forbidden');
    const opinionId = c.req.param('opinionId');
    if (!esUuid(opinionId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const { decision } = cuerpo as Record<string, unknown>;
    if (decision !== 'aprobado' && decision !== 'rechazado')
      return problema(c, 422, 'decision_invalida', 'Unprocessable Entity');

    const op = await datos.comentarioParaModerar(actor.municipalidadId, opinionId);
    if (!op) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (op.estadoComentario !== 'pendiente') return problema(c, 409, 'ya_moderado', 'Conflict');

    const ok = await datos.decidirComentario(actorActual(actor, sesion), opinionId, decision);
    if (!ok) return problema(c, 409, 'ya_moderado', 'Conflict');

    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: decision === 'aprobado' ? 'comentario.aprobado' : 'comentario.rechazado',
      elemento_tipo: 'comentario',
      elemento_id: opinionId,
      detalle: { obraId: op.obraId },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.json({ id: opinionId, decision });
  });

  app.post('/grupos/:grupoId/decidir', async (c) => {
    const actor = c.get('perfil');
    const sesion = c.get('sesion');
    if (!puedeDecidirGrupo(actor.rol)) return problema(c, 403, 'prohibido', 'Forbidden');
    const grupoId = c.req.param('grupoId');
    if (!esUuid(grupoId)) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const { decision } = cuerpo as Record<string, unknown>;
    if (decision !== 'reintegrado' && decision !== 'mantenido_fuera')
      return problema(c, 422, 'decision_invalida', 'Unprocessable Entity');

    const grupo = await datos.grupoParaDecidir(actor.municipalidadId, grupoId);
    if (!grupo) return problema(c, 404, 'no_encontrado', 'Not Found');
    if (grupo.estado !== 'separado') return problema(c, 409, 'ya_moderado', 'Conflict');

    const ahora = reloj.ahora();
    const ok = await datos.decidirGrupo(actorActual(actor, sesion), grupoId, {
      decision,
      decididoEn: ahora,
    });
    if (!ok) return problema(c, 409, 'ya_moderado', 'Conflict');

    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'grupo.decidido',
      elemento_tipo: 'grupo',
      elemento_id: grupoId,
      motivo: decision,
      detalle: { obraId: grupo.obraId },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.json({ id: grupoId, decision });
  });

  app.get('/auditoria', async (c) => {
    const actor = c.get('perfil');
    if ((!puedeConsultarAuditoria(actor.rol) && !actor.cuentaDemo) || actor.funcionarioPrueba)
      return problema(c, 403, 'prohibido', 'Forbidden');
    const obraId = c.req.query('obraId')?.trim() || undefined;
    const personaId = c.req.query('personaId')?.trim() || undefined;
    const accion = c.req.query('accion')?.trim() || undefined;
    if (obraId !== undefined && !esUuid(obraId))
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const entradas = await datos.auditoria(actor.municipalidadId, {
      ...(obraId && { obraId }),
      ...(personaId && { personaId }),
      ...(accion && { accion }),
    });
    return c.json(
      entradas.map((e) => ({
        id: e.id,
        personaId: e.personaId,
        personaNombre: e.personaNombre,
        accion: e.accion,
        elementoTipo: e.elementoTipo,
        elementoId: e.elementoId,
        motivo: e.motivo,
        notaInterna: e.notaInterna,
        creadaEn: e.creadaEn.toISOString(),
      })),
    );
  });

  app.get('/funcionarios', async (c) => {
    const actor = c.get('perfil');
    if (!puedeAdministrar(actor.rol) || actor.cuentaDemo || actor.funcionarioPrueba)
      return problema(c, 403, 'prohibido', 'Forbidden');
    const lista = await datos.funcionarios(actor.municipalidadId);
    return c.json(
      lista.map((f) => ({
        id: f.id,
        correo: f.correo,
        nombre: f.nombre,
        estado: f.estado,
        rol: f.rol,
        cuentaDemo: f.cuentaDemo,
        funcionarioPrueba: f.funcionarioPrueba,
        creadoEn: f.creadoEn.toISOString(),
        asignadoEn: f.asignadoEn ? f.asignadoEn.toISOString() : null,
      })),
    );
  });

  app.post('/funcionarios', async (c) => {
    const actor = c.get('perfil');
    if (!puedeAdministrar(actor.rol) || actor.cuentaDemo || actor.funcionarioPrueba)
      return problema(c, 403, 'prohibido', 'Forbidden');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const { correo: correoRaw, nombre: nombreRaw, rol } = cuerpo as Record<string, unknown>;
    if (typeof correoRaw !== 'string' || typeof nombreRaw !== 'string' || typeof rol !== 'string')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const correo = correoRaw.trim().toLowerCase();
    const nombre = nombreRaw.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 254)
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    if (nombre.length < 1 || nombre.length > 120)
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    if (!esRolPanel(rol)) return problema(c, 422, 'rol_invalido', 'Unprocessable Entity');

    const existentes = await datos.funcionarios(actor.municipalidadId);
    if (existentes.some((f) => f.correo.toLowerCase() === correo))
      return problema(c, 409, 'ya_existe', 'Conflict');

    let invitado: { readonly id: string; readonly correo: string };
    try {
      invitado = await identidad.invitar({ correo, nombre });
    } catch {
      return problema(c, 409, 'ya_existe', 'Conflict');
    }
    const ahora = reloj.ahora();
    let creado;
    try {
      creado = await datos.crearFuncionario({
        id: invitado.id,
        municipalidadId: actor.municipalidadId,
        correo,
        nombre,
        rol,
        asignadoPor: actor.id,
        asignadoEn: ahora,
      });
    } catch (err) {
      if (err && typeof err === 'object' && 'codigo' in err && err.codigo === '23505')
        return problema(c, 409, 'ya_existe', 'Conflict');
      throw err;
    }
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'funcionario.invitado',
      elemento_tipo: 'funcionario',
      elemento_id: creado.id,
      detalle: { rol },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.json(
      {
        id: creado.id,
        correo: creado.correo,
        nombre: creado.nombre,
        estado: creado.estado,
        rol: creado.rol,
        cuentaDemo: creado.cuentaDemo,
        funcionarioPrueba: creado.funcionarioPrueba,
        creadoEn: creado.creadoEn.toISOString(),
        asignadoEn: creado.asignadoEn ? creado.asignadoEn.toISOString() : null,
      },
      201,
    );
  });

  app.patch('/funcionarios/:id/rol', async (c) => {
    const actor = c.get('perfil');
    const id = c.req.param('id');
    if (
      !puedeAdministrar(actor.rol) ||
      actor.cuentaDemo ||
      actor.funcionarioPrueba ||
      actor.id === id
    )
      return problema(c, 403, 'prohibido', 'Forbidden');
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const cuerpo: unknown = await c.req.json().catch(() => null);
    if (!cuerpo || typeof cuerpo !== 'object')
      return problema(c, 422, 'pedido_invalido', 'Unprocessable Entity');
    const { rol } = cuerpo as Record<string, unknown>;
    if (typeof rol !== 'string' || !esRolPanel(rol))
      return problema(c, 422, 'rol_invalido', 'Unprocessable Entity');
    const destino = await datos.perfil(id);
    if (!destino || destino.municipalidadId !== actor.municipalidadId || destino.cuentaDemo)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    if (destino.estado === 'de_baja') return problema(c, 409, 'dado_de_baja', 'Conflict');
    if (destino.rol === rol) return c.json({ id, rol });
    const ahora = reloj.ahora();
    const ok = await datos.cambiarRol(actor.municipalidadId, id, {
      rol,
      asignadoPor: actor.id,
      asignadoEn: ahora,
    });
    if (!ok) return problema(c, 404, 'no_encontrado', 'Not Found');
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'rol.cambiado',
      elemento_tipo: 'rol',
      elemento_id: id,
      detalle: { anterior: destino.rol, nuevo: rol },
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.json({ id, rol });
  });

  app.post('/funcionarios/:id/baja', async (c) => {
    const actor = c.get('perfil');
    const id = c.req.param('id');
    if (
      !puedeAdministrar(actor.rol) ||
      actor.cuentaDemo ||
      actor.funcionarioPrueba ||
      actor.id === id
    )
      return problema(c, 403, 'prohibido', 'Forbidden');
    const destino = await datos.perfil(id);
    if (!destino || destino.municipalidadId !== actor.municipalidadId || destino.cuentaDemo)
      return problema(c, 404, 'no_encontrado', 'Not Found');
    if (destino.estado === 'de_baja') return problema(c, 409, 'dado_de_baja', 'Conflict');
    await identidad.darDeBaja(id);
    const ok = await datos.darDeBajaFuncionario(actor.municipalidadId, id);
    if (!ok) return problema(c, 409, 'dado_de_baja', 'Conflict');
    const ahora = reloj.ahora();
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'funcionario.baja',
      elemento_tipo: 'funcionario',
      elemento_id: id,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.body(null, 204);
  });

  app.post('/funcionarios/:id/reiniciar-segundo-factor', async (c) => {
    const actor = c.get('perfil');
    const id = c.req.param('id');
    if (
      !puedeAdministrar(actor.rol) ||
      actor.cuentaDemo ||
      actor.funcionarioPrueba ||
      actor.id === id
    )
      return problema(c, 403, 'prohibido', 'Forbidden');
    const destino = await datos.perfil(id);
    if (
      !destino ||
      destino.municipalidadId !== actor.municipalidadId ||
      destino.cuentaDemo ||
      destino.estado !== 'activo'
    )
      return problema(c, 404, 'no_encontrado', 'Not Found');
    const ahora = reloj.ahora();
    await identidad.reiniciarSegundoFactor(id);
    await datos.auditar({
      municipalidad_id: actor.municipalidadId,
      persona_id: actor.id,
      persona_nombre: actor.nombre,
      accion: 'segundo_factor.reiniciado',
      elemento_tipo: 'funcionario',
      elemento_id: id,
      creada_en: ahora.toISOString(),
      anonimizar_en: anonimizarEn(ahora, actor),
    });
    return c.body(null, 204);
  });
  return app;
}
