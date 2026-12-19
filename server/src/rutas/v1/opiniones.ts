import { Hono, type Context } from 'hono';
import {
  detectarGruposCoordinados,
  esTokenDispositivo,
  filtrarComentario,
  finDeRetencionClaveDia,
  finDeRetencionClaveSemana,
  finDeRetencionHuella,
  huellaRedDia,
  idAnonimoOpinion,
  identificadorRotativo,
  numeroVigente,
  periodoDia,
  respuestaAlVecino,
  semanaDeCaptura,
  ZONA_HORARIA_PAIS,
} from '@obravecina/domain';
import type { Calificacion, EstadoCaptura } from '@obravecina/ports';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { esUuid } from './validacion.js';

/**
 * `POST /api/v1/opiniones` (T010, T018; FR-001, FR-002, FR-006, FR-007, FR-025; D-40, D-41).
 * Recibe el token y el id de la captura solo para validar. La fila guardada no lleva captura,
 * token, IP ni huella. El filtro de datos personales llega con T021; hasta entonces el comentario
 * El comentario se filtra antes de guardarlo (T022, FR-008, FR-009).
 */

const ENVIADA: ReadonlySet<EstadoCaptura> = new Set([
  'en_cuarentena',
  'revisada',
  'aprobada',
  'rechazada',
]);

type Objeto = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

async function cuerpoJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const invalido = (c: Context) => problema(c, 400, 'pedido_invalido', 'Bad Request');

interface PedidoOpinion {
  readonly capturaId: string;
  readonly tokenDispositivo: string;
  readonly calificacion: Calificacion;
  readonly temas: readonly string[];
  readonly comentario: string | null;
}

function leerPedido(cuerpo: unknown): PedidoOpinion | undefined {
  if (!esObjeto(cuerpo)) return;
  const permitidas = new Set([
    'capturaId',
    'tokenDispositivo',
    'calificacion',
    'temas',
    'comentario',
  ]);
  if (!Object.keys(cuerpo).every((k) => permitidas.has(k))) return;
  const { capturaId, tokenDispositivo, calificacion } = cuerpo;
  if (typeof capturaId !== 'string' || !esUuid(capturaId)) return;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo)) return;
  if (
    calificacion !== 1 &&
    calificacion !== 2 &&
    calificacion !== 3 &&
    calificacion !== 4 &&
    calificacion !== 5
  ) {
    return;
  }
  const maxTemas = numeroVigente('opinion.temas_max_por_opinion');
  const maxComentario = numeroVigente('opinion.comentario_max_caracteres');
  let temas: string[] = [];
  if (cuerpo['temas'] !== undefined) {
    if (!Array.isArray(cuerpo['temas']) || cuerpo['temas'].length > maxTemas) return;
    const vistos = new Set<string>();
    for (const tema of cuerpo['temas']) {
      if (typeof tema !== 'string' || !esUuid(tema) || vistos.has(tema)) return;
      vistos.add(tema);
    }
    temas = [...vistos];
  }
  let comentario: string | null = null;
  if (cuerpo['comentario'] !== undefined) {
    if (typeof cuerpo['comentario'] !== 'string' || cuerpo['comentario'].length > maxComentario) {
      return;
    }
    const texto = cuerpo['comentario'].trim();
    comentario = texto.length === 0 ? null : texto;
  }
  return { capturaId, tokenDispositivo, calificacion, temas, comentario };
}

async function idDelDia(d: DependenciasV1, token: string, dia: string): Promise<string> {
  const clave = await d.claves.claveDelPeriodo(
    'captura_dia',
    dia,
    finDeRetencionClaveDia(dia, ZONA_HORARIA_PAIS),
  );
  return identificadorRotativo(clave, token, 'captura_dia', dia);
}

export async function yaOpinoEstaSemana(
  d: DependenciasV1,
  token: string,
  puntoId: string,
  capturadaEn: Date,
): Promise<boolean> {
  if (!d.opiniones) return false;
  const semana = semanaDeCaptura(capturadaEn);
  const clave = await d.claves.claveDelPeriodo(
    'opinion_semana',
    semana,
    finDeRetencionClaveSemana(semana),
  );
  const id = await idAnonimoOpinion(clave, token, puntoId, semana);
  return (await d.opiniones.porIdAnonimoSemana(id)) !== undefined;
}

export function crearRutasOpiniones(d: DependenciasV1) {
  return new Hono().post('/', sinRegistroDeCuerpo(), async (c) => {
    if (!d.opiniones || !d.temas) return problema(c, 404, 'no_encontrado', 'Not Found');
    const pedido = leerPedido(await cuerpoJson(c));
    if (!pedido) return invalido(c);

    const captura = await d.capturas.obtener(pedido.capturaId);
    const maxHoras = numeroVigente('captura.envio_pendiente_max_horas');
    const ahora = d.reloj.ahora();
    const dia = captura && periodoDia(captura.capturadaEn, ZONA_HORARIA_PAIS);
    const propia =
      captura !== undefined &&
      dia !== undefined &&
      (await idDelDia(d, pedido.tokenDispositivo, dia)) === captura.idAnonimoDia;
    const vigente =
      captura !== undefined &&
      ahora.getTime() - captura.capturadaEn.getTime() <= maxHoras * 3_600_000 &&
      captura.capturadaEn.getTime() <= ahora.getTime();
    if (!captura || !propia || !vigente || !ENVIADA.has(captura.estado)) {
      return problema(c, 422, 'captura_invalida', 'Unprocessable');
    }

    const punto = await d.puntos.porId(captura.puntoId);
    if (!punto) return problema(c, 422, 'captura_invalida', 'Unprocessable');

    if (pedido.temas.length > 0) {
      if (!punto.municipalidadId) return problema(c, 422, 'temas_invalidos', 'Unprocessable');
      const activos = new Set((await d.temas.activosDe(punto.municipalidadId)).map((t) => t.id));
      if (pedido.temas.some((id) => !activos.has(id))) {
        return problema(c, 422, 'temas_invalidos', 'Unprocessable');
      }
    }

    const semana = semanaDeCaptura(captura.capturadaEn);
    const clave = await d.claves.claveDelPeriodo(
      'opinion_semana',
      semana,
      finDeRetencionClaveSemana(semana),
    );
    const idAnonimoSemana = await idAnonimoOpinion(
      clave,
      pedido.tokenDispositivo,
      captura.puntoId,
      semana,
    );
    const filtrado = filtrarComentario(pedido.comentario, 'es');
    const guardada = await d.opiniones.registrar({
      puntoId: captura.puntoId,
      obraId: punto.obraId,
      semana,
      calificacion: pedido.calificacion,
      temas: pedido.temas,
      comentario: filtrado.comentario,
      comentarioTuvoOcultamiento: filtrado.tuvoOcultamiento,
      estadoComentario: filtrado.comentario ? 'pendiente' : null,
      idAnonimoSemana,
      creadaEn: ahora,
    });
    if (!guardada.ok) return problema(c, 409, 'ya_opino_esta_semana', 'Conflict');
    // 007 D-94 camino 2: la opinión nunca regenera, solo marca la instantánea como sucia.
    await d.paginaPublica?.marcarSucia(punto.obraId, ahora).catch(() => {});
    await registrarHuellaYDetectar(
      d,
      c,
      guardada.opinion.id,
      idAnonimoSemana,
      captura.puntoId,
      ahora,
    );
    return c.json(
      respuestaAlVecino({
        comentarioTuvoOcultamiento: guardada.opinion.comentarioTuvoOcultamiento,
      }),
      201,
    );
  });
}

function finDelDiaLima(ahora: Date): Date {
  const dia = periodoDia(ahora, ZONA_HORARIA_PAIS);
  const inicio = new Date(`${dia}T05:00:00.000Z`);
  return new Date(inicio.getTime() + 86_400_000);
}

async function registrarHuellaYDetectar(
  d: DependenciasV1,
  c: Context,
  opinionId: string,
  idAnonimoSemana: string,
  puntoId: string,
  ahora: Date,
): Promise<void> {
  try {
    if (!d.huellas || !d.grupos || !d.opiniones || !d.origen) return;
    const ip = d.origen.ipCliente({ cabeceras: { get: (nombre) => c.req.header(nombre) ?? null } });
    if (!ip) return;
    const dia = periodoDia(ahora, ZONA_HORARIA_PAIS);
    const clave = await d.claves.claveDelPeriodo(
      'huella_red_dia',
      dia,
      finDeRetencionHuella(finDelDiaLima(ahora)),
    );
    const huella = await huellaRedDia(clave, ip);
    await d.huellas.guardar({
      opinionId,
      huellaRed: huella,
      idAnonimoSemana,
      borrarDespuesDe: finDeRetencionHuella(ahora),
    });

    const delPunto = await d.opiniones.listarDelPunto(puntoId);
    const delDia = delPunto.filter((o) => periodoDia(o.creadaEn, ZONA_HORARIA_PAIS) === dia);
    const paraDetectar = await Promise.all(
      delDia.map(async (o) => ({
        id: o.id,
        calificacion: o.calificacion,
        temas: o.temas,
        huellaRed: (await d.huellas?.obtener(o.id))?.huellaRed ?? null,
        idAnonimoSemana: o.idAnonimoSemana,
        estado: o.estado,
      })),
    );
    const grupos = detectarGruposCoordinados(paraDetectar);
    const existentes = await d.grupos.delPunto(puntoId);
    for (const grupo of grupos) {
      const firma = `${grupo.calificacion}|${[...grupo.temas].sort().join(',')}`;
      const previo = existentes.find(
        (g) => g.dia === dia && `${g.calificacion}|${[...g.temas].sort().join(',')}` === firma,
      );
      if (previo && previo.estado !== 'separado') continue;
      const guardado = await d.grupos.guardar({
        id: previo?.id ?? crypto.randomUUID(),
        puntoId,
        dia,
        calificacion: grupo.calificacion,
        temas: grupo.temas,
        cantidad: grupo.cantidad,
        redes: grupo.redes,
        telefonos: grupo.telefonos,
        estado: 'separado',
        decididoPor: null,
        decididoEn: null,
      });
      await d.opiniones.asignarGrupo(grupo.opinionIds, guardado.id, 'separada');
    }
  } catch {
    // La detección no cambia la respuesta al vecino (FR-011).
  }
}
