import { numeroVigente } from './configuracion/index.js';
import type { MetaBarrio } from './metas-barrio.js';
import {
  type CuadroPublico,
  type InstantaneaPublica,
  type PuntoPublico,
  vistaPublica,
} from './pagina-publica.js';

/**
 * Proyección pública de la API (008 FR-004, FR-005; D-120): `ResumenObra` y `TimeLapse` de
 * `contracts/openapi.yaml`, calculadas solo con la `InstantaneaPublica` de 007. Los tipos de salida
 * no tienen campo para comentarios, códigos de caso, contactos ni datos de funcionarios, así que
 * una instantánea no puede filtrarlos aunque algún día traiga más columnas.
 */

export type IdiomaApi = 'es' | 'en';

export interface FotoApi {
  readonly fecha: string;
  /** URL absoluta de la versión liviana (480 px). */
  readonly reducida: string;
  /** URL absoluta de la versión grande (1280 px). */
  readonly completa: string;
}

export interface PuntoResumenApi {
  readonly codigo: string;
  readonly nombre_publico: string;
  readonly estado: 'activo' | 'inactivo';
  readonly ultima_foto: FotoApi | null;
  readonly time_lapse: string;
}

export interface ResumenObraApi {
  readonly cui: string;
  readonly nombre: string;
  readonly estado: 'activa' | 'terminada';
  readonly municipalidad: string;
  readonly ficha: {
    readonly descripcion: string;
    readonly ejecutor: string;
    readonly monto: { readonly valor: number; readonly moneda: string };
    readonly plazo: { readonly inicio: string; readonly fin: string };
    readonly avance_pct: number;
    readonly fuente: string;
    readonly datos_al: string;
  } | null;
  readonly animo: {
    readonly base: number;
    readonly pocas_opiniones: boolean;
    readonly promedio: number | null;
    readonly distribucion: readonly number[] | null;
  };
  readonly temas: readonly { readonly texto: string; readonly menciones: number }[];
  readonly metas: readonly { readonly tipo: string; readonly texto: string }[];
  readonly respuestas: readonly {
    readonly texto: string;
    readonly idioma: IdiomaApi;
    readonly publicada_en: string;
  }[];
  readonly puntos: readonly PuntoResumenApi[];
  readonly generado_en: string;
}

export interface TimeLapseApi {
  readonly cui: string;
  readonly punto: { readonly codigo: string; readonly nombre_publico: string };
  /** Solo fotos aprobadas, de la más antigua a la más nueva. */
  readonly fotos: readonly FotoApi[];
}

const TEXTOS_META = {
  es: {
    racha_semanas: (n: number) =>
      `El barrio lleva ${n} ${n === 1 ? 'semana seguida' : 'semanas seguidas'} con fotos`,
    puntos_con_foto_semana: (n: number, total?: number) =>
      total === undefined || total === n
        ? n === 1
          ? 'El punto tiene foto esta semana'
          : `Los ${n} puntos tienen foto esta semana`
        : `${n} de ${total} puntos tienen foto esta semana`,
    respuestas_publicadas: (n: number) =>
      `La municipalidad ya publicó ${n} ${n === 1 ? 'respuesta' : 'respuestas'}`,
  },
  en: {
    racha_semanas: (n: number) =>
      `The neighborhood has had photos for ${n} ${n === 1 ? 'week' : 'weeks'} in a row`,
    puntos_con_foto_semana: (n: number, total?: number) =>
      total === undefined || total === n
        ? n === 1
          ? 'The spot has a photo this week'
          : `All ${n} spots have a photo this week`
        : `${n} of ${total} spots have a photo this week`,
    respuestas_publicadas: (n: number) =>
      `The municipality has published ${n} ${n === 1 ? 'reply' : 'replies'}`,
  },
} as const;

function textoMeta(m: MetaBarrio, idioma: IdiomaApi): string {
  const t = TEXTOS_META[idioma];
  return m.tipo === 'puntos_con_foto_semana' ? t[m.tipo](m.valor, m.total) : t[m.tipo](m.valor);
}

/** Quita la barra final para poder unir la base con una ruta que empieza con `/`. */
const sinBarraFinal = (base: string) => base.replace(/\/+$/, '');

function fotoApi(c: CuadroPublico, base: string): FotoApi {
  const imagen = (ancho: 480 | 1280) => `${base}/api/v1/publica/imagenes/${c.clave}-${ancho}.webp`;
  return { fecha: c.capturadaEn, reducida: imagen(480), completa: imagen(1280) };
}

function puntoResumen(p: PuntoPublico, cui: string, base: string): PuntoResumenApi {
  const ultima = p.cuadros[0];
  return {
    codigo: p.codigo,
    nombre_publico: p.nombre,
    estado: p.estado,
    ultima_foto: ultima ? fotoApi(ultima, base) : null,
    time_lapse: `${base}/api/v1/obras/${encodeURIComponent(cui)}/puntos/${p.codigo}/time-lapse`,
  };
}

/**
 * `ResumenObra`. `base` es el origen público (sin ruta) con el que se arman los enlaces. Con menos
 * de `opinion.minimo_publicar` opiniones sale `pocas_opiniones: true` y ninguna cifra ni tema.
 */
export function resumenApi(
  inst: InstantaneaPublica,
  base: string,
  idioma: IdiomaApi = 'es',
  minimo: number = numeroVigente('opinion.minimo_publicar'),
): ResumenObraApi {
  const origen = sinBarraFinal(base);
  const vista = vistaPublica(inst, idioma);
  const r = vista.resultado;
  const pocas = r.pocasOpiniones || r.base < minimo;
  const f = inst.ficha;
  return {
    cui: inst.obra.cui,
    nombre: inst.obra.nombre,
    estado: inst.obra.estado,
    municipalidad: inst.obra.municipalidad,
    ficha: f
      ? {
          descripcion: f.queSeConstruye,
          ejecutor: f.ejecutor,
          monto: { valor: f.monto, moneda: f.moneda },
          plazo: { inicio: f.plazoInicio, fin: f.plazoFin },
          avance_pct: f.avancePct,
          fuente: f.fuente,
          datos_al: f.datosAl,
        }
      : null,
    animo: {
      base: r.base,
      pocas_opiniones: pocas,
      promedio: pocas ? null : r.promedio,
      distribucion: pocas ? null : r.distribucion,
    },
    temas: pocas ? [] : (r.temasTop ?? []).map((t) => ({ texto: t.tema, menciones: t.cantidad })),
    metas: inst.metas.map((m) => ({ tipo: m.tipo, texto: textoMeta(m, idioma) })),
    respuestas: vista.respuestas.map((x) => ({
      texto: x.texto.texto,
      idioma: x.texto.idioma,
      publicada_en: x.publicadaEn,
    })),
    puntos: inst.puntos.map((p) => puntoResumen(p, inst.obra.cui, origen)),
    generado_en: inst.generadaEn,
  };
}

/** `TimeLapse` de un punto, o `undefined` si el código no es de la obra. */
export function timeLapseApi(
  inst: InstantaneaPublica,
  codigo: string,
  base: string,
): TimeLapseApi | undefined {
  const punto = inst.puntos.find((p) => p.codigo === codigo);
  if (!punto) return undefined;
  const origen = sinBarraFinal(base);
  return {
    cui: inst.obra.cui,
    punto: { codigo: punto.codigo, nombre_publico: punto.nombre },
    // La instantánea guarda el más reciente primero; el time-lapse se cuenta de antes a después.
    fotos: [...punto.cuadros].reverse().map((c) => fotoApi(c, origen)),
  };
}
