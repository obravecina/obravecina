import { Hono, type Context } from 'hono';
import {
  detectarIdioma,
  detectarSensible,
  esTokenDispositivo,
  estadoPublicoCaso,
  filtrarComentario,
  finDeRetencionClaveDia,
  formatearCodigoCaso,
  generarCodigoCaso,
  hashCodigoCaso,
  identificadorRotativo,
  LISTA_POR_DEFECTO,
  normalizarCodigoCaso,
  numeroVigente,
  periodoDia,
  transicionCaso,
  vencido,
  ZONA_HORARIA_PAIS,
  type EstadoCaso,
  type MarcaCaso,
  type ViaCaso,
} from '@obravecina/domain';
import type { CasoPublico, ObraParaCaso } from '@obravecina/ports';
import { sinRegistroDeCuerpo } from '../../middleware/sin-registro-de-cuerpo.js';
import { problema } from '../../problema.js';
import type { DependenciasV1 } from './dependencias.js';
import { vistaFicha } from './fichas.js';

/**
 * Preguntas con código de caso, lado del vecino (006 US1; contracts/casos.openapi.yaml).
 * Reciben la pregunta y el token del teléfono, así que cada ruta lleva `sinRegistroDeCuerpo()` y
 * ninguna `conMensajeDeError()` (FR-013, D-72). El código viaja siempre en el cuerpo, nunca en la
 * URL. Estas rutas no llaman a la IA (D-77): el borrador se prepara en el panel.
 * Citado: data-model.md `casos.via`, `casos.pregunta` y `casos.caso_anterior_id`.
 */

const VIAS: readonly ViaCaso[] = ['emergencia', 'denuncia', 'consulta'];
const CLAVES_NUEVO_CASO = ['obraCui', 'via', 'pregunta', 'tokenDispositivo', 'casoAnteriorCodigo'];
const MAX_CODIGOS = 20;

async function cuerpoJson(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    return undefined;
  }
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

interface PedidoCaso {
  readonly obraCui: string;
  readonly via: ViaCaso;
  readonly pregunta: string;
  readonly tokenDispositivo: string;
  readonly casoAnteriorCodigo?: string;
}

/** `'campo_no_permitido'` si sobra una clave (D-88); `undefined` si falta o no vale algo. */
function leerPedido(cuerpo: unknown): PedidoCaso | 'campo_no_permitido' | undefined {
  if (!esObjeto(cuerpo)) return undefined;
  if (Object.keys(cuerpo).some((k) => !CLAVES_NUEVO_CASO.includes(k))) return 'campo_no_permitido';
  const { obraCui, via, pregunta, tokenDispositivo, casoAnteriorCodigo } = cuerpo;
  if (typeof obraCui !== 'string' || obraCui.length === 0 || obraCui.length > 64) return undefined;
  if (typeof via !== 'string' || !VIAS.includes(via as ViaCaso)) return undefined;
  if (typeof pregunta !== 'string') return undefined;
  if (typeof tokenDispositivo !== 'string' || !esTokenDispositivo(tokenDispositivo))
    return undefined;
  if (
    casoAnteriorCodigo !== undefined &&
    (typeof casoAnteriorCodigo !== 'string' || casoAnteriorCodigo.length > 20)
  )
    return undefined;
  return {
    obraCui,
    via: via as ViaCaso,
    pregunta,
    tokenDispositivo,
    ...(casoAnteriorCodigo !== undefined && { casoAnteriorCodigo }),
  };
}

/** Sin letras ni dígitos propios: vacía, solo un enlace o solo un dato oculto (FR-001). */
function sinContenido(texto: string): boolean {
  const sinEnlaces = texto
    .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ')
    .replace(/\[dato oculto\]/gi, ' ')
    .replace(/\[hidden data\]/gi, ' ');
  return !/[\p{L}\p{N}]/u.test(sinEnlaces);
}

function palabrasDe(obra: ObraParaCaso) {
  return [
    ...LISTA_POR_DEFECTO,
    ...obra.palabrasClave.map((p) => ({ termino: p.termino, tipo: p.tipo, idioma: p.idioma })),
  ];
}

/** Marca, barrera y requiere_persona. Falla cerrada: ante la duda va a una persona (FR-020). */
function clasificar(via: ViaCaso, pregunta: string, obra: ObraParaCaso) {
  if (via === 'emergencia') {
    return {
      marca: 'peligro' as MarcaCaso,
      barrera: 'boton' as const,
      mostrarEmergencia: true,
    };
  }
  if (via === 'denuncia') {
    return { marca: null, barrera: 'boton' as const, mostrarEmergencia: false };
  }
  let d: ReturnType<typeof detectarSensible>;
  try {
    d = detectarSensible(pregunta, palabrasDe(obra));
  } catch {
    // La lista de la municipalidad no cargó bien: se trata como no revisada (FR-020).
    d = { resultado: 'indeterminado', mostrarEmergencia: false };
  }
  if (d.resultado === 'peligro') {
    return { marca: 'peligro' as MarcaCaso, barrera: 'lista' as const, mostrarEmergencia: true };
  }
  if (d.resultado === 'sensible') {
    return { marca: 'sensible' as MarcaCaso, barrera: 'lista' as const, mostrarEmergencia: false };
  }
  if (d.resultado === 'indeterminado') {
    return {
      marca: 'sensible' as MarcaCaso,
      barrera: 'indeterminado' as const,
      mostrarEmergencia: false,
    };
  }
  return { marca: null, barrera: null, mostrarEmergencia: false };
}

const vistaEstado: Readonly<Record<string, string>> = {
  revisada: 'en_revision',
  atencion_personal: 'atencion_personal',
  respondido: 'respondido',
  cerrado: 'cerrado',
  archivado: 'archivado',
};

export function crearRutasCasos(d: DependenciasV1) {
  const repo = d.casos;
  /** Lo que ve el vecino de un caso, sin marca, barrera ni notas (FR-003, FR-029). */
  async function vistaCaso(f: CasoPublico) {
    if (!repo) throw new Error('casos no disponibles');
    const ahora = d.reloj.ahora();
    const dias = numeroVigente('caso.respuesta_objetivo_dias');
    const esVencido = vencido(
      { estado: f.estado as EstadoCaso, ultimaActualizacionEn: f.ultimaActualizacionEn },
      ahora,
      dias,
    );
    const publico = estadoPublicoCaso({ estado: f.estado as EstadoCaso, vencido: esVencido });
    const canal =
      publico.canal === 'general'
        ? (await repo.obraParaCaso(f.obraCui))?.canales.find((x) => x.tipo === 'general')
        : undefined;
    const mostrarRespuesta =
      f.respuesta && (publico.vista === 'respondido' || publico.vista === 'cerrado');
    return {
      estado: vistaEstado[publico.vista] ?? 'en_revision',
      pregunta: f.pregunta,
      obraCui: f.obraCui,
      ...(mostrarRespuesta &&
        f.respuesta && {
          respuesta: {
            texto: f.respuesta.texto,
            idioma: f.respuesta.idioma,
            aprobadaEn: f.respuesta.aprobadaEn.toISOString(),
            puedeReaccionar: f.estado === 'respondido' && f.respuesta.reaccion === null,
            id: f.respuesta.id,
          },
        }),
      vencido: publico.sigueEnRevision,
      ultimaActualizacionEn: f.ultimaActualizacionEn.toISOString(),
      ...(canal && {
        canalGeneral: {
          nombreEs: canal.nombreEs,
          nombreEn: canal.nombreEn,
          telefono: canal.telefono,
          enlace: canal.enlace,
        },
      }),
    };
  }
  return new Hono()
    .post('/', sinRegistroDeCuerpo(), async (c) => {
      if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
      const pedido = leerPedido(await cuerpoJson(c));
      if (pedido === 'campo_no_permitido') {
        return problema(c, 400, 'campo_no_permitido', 'Bad Request');
      }
      if (!pedido) return problema(c, 400, 'pedido_invalido', 'Bad Request');

      const obra = await repo.obraParaCaso(pedido.obraCui);
      if (!obra) return problema(c, 404, 'obra_no_encontrada', 'Not Found');
      if (pedido.pregunta.length > obra.preguntaMaxCaracteres) {
        return problema(c, 400, 'pregunta_larga', 'Bad Request');
      }
      const idioma = detectarIdioma(pedido.pregunta);
      // FR-013: nombres, DNI y teléfonos se ocultan antes de guardar; nada se guarda sin filtrar.
      const filtrada = filtrarComentario(pedido.pregunta, idioma === 'en' ? 'en' : 'es').comentario;
      if (filtrada === null || sinContenido(filtrada)) {
        return problema(c, 400, 'pregunta_vacia', 'Bad Request');
      }
      const pregunta = filtrada.slice(0, obra.preguntaMaxCaracteres);
      const clase = clasificar(pedido.via, pedido.pregunta, obra);
      const requierePersona = clase.marca !== null || pedido.via !== 'consulta';

      // FR-014: cupo por teléfono y día de Lima. Se gasta al final, cuando el pedido ya vale.
      const ahora = d.reloj.ahora();
      const dia = periodoDia(ahora, ZONA_HORARIA_PAIS);
      const clave = await d.claves.claveDelPeriodo(
        'caso_dia',
        dia,
        finDeRetencionClaveDia(dia, ZONA_HORARIA_PAIS),
      );
      const idCupo = await identificadorRotativo(clave, pedido.tokenDispositivo, 'caso_dia', dia);
      if (!(await repo.tomarCupo({ idAnonimoDia: idCupo, dia, maximo: obra.preguntasPorDia }))) {
        return problema(c, 429, 'limite_diario', 'Too Many Requests');
      }

      const normalAnterior = pedido.casoAnteriorCodigo
        ? normalizarCodigoCaso(pedido.casoAnteriorCodigo)
        : null;
      const codigo = generarCodigoCaso();
      await repo.crear({
        obraId: obra.id,
        codigoHash: await hashCodigoCaso(codigo),
        via: pedido.via,
        pregunta,
        idioma,
        marca: clase.marca,
        barrera: clase.barrera,
        requierePersona,
        estado: requierePersona ? 'atencion_personal' : 'abierto',
        casoAnteriorHash: normalAnterior ? await hashCodigoCaso(normalAnterior) : null,
      });
      return c.json(
        {
          codigo: formatearCodigoCaso(codigo),
          estado: requierePersona ? 'atencion_personal' : 'en_revision',
          requierePersona,
          mostrarEmergencia: clase.mostrarEmergencia,
          mostrarCanalDenuncia: pedido.via === 'denuncia' || clase.marca === 'sensible',
          ficha: vistaFicha(obra.ficha),
        },
        201,
      );
    })

    .post('/estado', sinRegistroDeCuerpo(), async (c) => {
      // FR-003: el código va en el cuerpo. Uno inexistente, borrado o mal escrito responde igual.
      if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
      const cuerpo = await cuerpoJson(c);
      const codigos = esObjeto(cuerpo) ? cuerpo['codigos'] : undefined;
      if (
        !Array.isArray(codigos) ||
        codigos.length < 1 ||
        codigos.length > MAX_CODIGOS ||
        Object.keys(cuerpo as object).some((k) => k !== 'codigos') ||
        codigos.some((x) => typeof x !== 'string')
      ) {
        return problema(c, 400, 'pedido_invalido', 'Bad Request');
      }
      const hashes: (string | null)[] = [];
      for (const codigo of codigos as string[]) {
        const normal = normalizarCodigoCaso(codigo);
        hashes.push(normal === null ? null : await hashCodigoCaso(normal));
      }
      const filas = new Map<string, CasoPublico>(
        (
          await repo.estadoPorCodigos([...new Set(hashes.filter((h): h is string => h !== null))])
        ).map((f) => [f.codigoHash, f]),
      );
      const resultados = [];
      for (const hash of hashes) {
        const f = hash === null ? undefined : filas.get(hash);
        resultados.push(f ? await vistaCaso(f) : { estado: 'no_encontrado' });
      }
      return c.json(resultados);
    })

    .post('/reaccion', sinRegistroDeCuerpo(), async (c) => {
      // FR-010, FR-012: solo sobre la última respuesta de un caso `respondido` y sin reacción.
      // Un código inexistente, cerrado o archivado responde igual (409 no_disponible, FR-003).
      // La auditoría la escribe la base en la misma transacción, sin texto (D-84).
      if (!repo) return problema(c, 404, 'no_encontrado', 'Not Found');
      const cuerpo = await cuerpoJson(c);
      if (
        !esObjeto(cuerpo) ||
        Object.keys(cuerpo).some((k) => k !== 'codigo' && k !== 'reaccion') ||
        typeof cuerpo['codigo'] !== 'string' ||
        cuerpo['codigo'].length > 20 ||
        (cuerpo['reaccion'] !== 'me_sirvio' && cuerpo['reaccion'] !== 'no_me_sirvio')
      ) {
        return problema(c, 400, 'pedido_invalido', 'Bad Request');
      }
      const reaccion = cuerpo['reaccion'];
      const normal = normalizarCodigoCaso(cuerpo['codigo']);
      const hash = normal === null ? null : await hashCodigoCaso(normal);
      const actual = hash === null ? undefined : (await repo.estadoPorCodigos([hash]))[0];
      const hacia: EstadoCaso = reaccion === 'me_sirvio' ? 'cerrado' : 'atencion_personal';
      if (
        hash === null ||
        !actual?.respuesta ||
        actual.respuesta.reaccion !== null ||
        !transicionCaso(
          { estado: actual.estado as EstadoCaso, requierePersona: actual.requierePersona },
          hacia,
        ).ok ||
        actual.estado !== 'respondido'
      ) {
        return problema(c, 409, 'no_disponible', 'Conflict');
      }
      if ((await repo.reaccionar(hash, actual.respuesta.id, reaccion)) !== 'ok') {
        return problema(c, 409, 'no_disponible', 'Conflict');
      }
      const nuevo = (await repo.estadoPorCodigos([hash]))[0];
      if (!nuevo) return problema(c, 409, 'no_disponible', 'Conflict');
      return c.json(await vistaCaso(nuevo));
    });
}
