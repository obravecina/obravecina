/**
 * Principio I: caras y placas se difuminan en el teléfono antes de subir.
 * Si el difuminado falla, la foto no se sube.
 */

import { nms, UMBRAL_IOU_NMS } from './cajas.js';
import {
  cajasDelMosaico,
  extraerMosaico,
  generarMosaicos,
  LADO_MOSAICO_PX,
  reducirParaDeteccion,
  reescalarCajas,
} from './mosaicos.js';
import type { Caja, Detector, ImagenRGBA, Lienzo, Rect, TipoZona } from './puertos.js';
import { difuminarZonas } from './tratamiento.js';

export type { Caja, Detector, ImagenRGBA, Lienzo, Rect, TipoZona } from './puertos.js';
export { modelosVigentes, placasBajoMeta, versionDetectores } from './manifiesto.js';
export {
  ALTO_PLACAS,
  ANCHO_PLACAS,
  LADO_CARAS,
  decodificarCaras,
  decodificarPlacas,
  filtrarCajas,
} from './decodificar.js';

export type ResultadoDifuminado =
  | {
      readonly estado: 'ok';
      readonly archivo: Uint8Array;
      readonly tipoMime: 'image/webp' | 'image/jpeg';
      readonly zonasAuto: number;
      readonly zonasVecino: number;
      readonly versionDetectores: string;
      /** FR-018: lo decide la versión publicada del detector de placas, no el teléfono. */
      readonly placasBajoMeta?: boolean;
    }
  | {
      readonly estado: 'error';
      readonly motivo:
        'modelo_no_carga' | 'huella_invalida' | 'fallo_deteccion' | 'fallo_codificacion';
    };

/** Valores vigentes del catálogo; edge-blur no lee configuración por su cuenta. */
export type ParametrosDifuminado = {
  margenPct: number;
  ladoMaxPx: number;
  pesoObjetivoKb: number;
  umbralCaras: number;
  umbralPlacas: number;
};

export interface DependenciasProceso {
  readonly detector: Detector;
  readonly lienzo: Lienzo;
  readonly parametros: ParametrosDifuminado;
  readonly zonasVecino?: readonly Rect[];
  /** FR-018. Si falta, se toma como falso. */
  readonly placasBajoMeta?: boolean;
}

const TIPOS: readonly TipoZona[] = ['cara', 'placa'];

function umbralDe(tipo: TipoZona, parametros: ParametrosDifuminado): number {
  return tipo === 'cara' ? parametros.umbralCaras : parametros.umbralPlacas;
}

function filtrar(cajas: readonly Caja[], parametros?: ParametrosDifuminado): Caja[] {
  if (!parametros) return [...cajas];
  return cajas.filter((caja) => caja.confianza >= umbralDe(caja.tipo, parametros));
}

async function detectarEn(detector: Detector, imagen: ImagenRGBA): Promise<Caja[]> {
  const cajas: Caja[] = [];
  for (const tipo of TIPOS) {
    cajas.push(...(await detector.detectar(imagen, tipo)));
  }
  return cajas;
}

/**
 * Detecta en la foto completa a resolución original, en la foto reducida a 640 px y en
 * mosaicos con traslape (D-32, FR-003, FR-017). Devuelve las cajas unidas.
 */
export async function detectarZonas(
  imagen: ImagenRGBA,
  detector: Detector,
  parametros?: ParametrosDifuminado,
): Promise<readonly Caja[]> {
  const acumuladas: Caja[] = [];

  acumuladas.push(...(await detectarEn(detector, imagen)));

  const reducida = reducirParaDeteccion(imagen, LADO_MOSAICO_PX);
  if (reducida !== imagen) {
    const cajasReducidas = await detectarEn(detector, reducida);
    acumuladas.push(
      ...reescalarCajas(cajasReducidas, reducida.ancho, reducida.alto, imagen.ancho, imagen.alto),
    );
  }

  for (const mosaico of generarMosaicos(imagen.ancho, imagen.alto)) {
    if (
      mosaico.ancho === imagen.ancho &&
      mosaico.alto === imagen.alto &&
      mosaico.x === 0 &&
      mosaico.y === 0
    ) {
      continue;
    }
    const recorte = extraerMosaico(imagen, mosaico);
    acumuladas.push(...cajasDelMosaico(await detectarEn(detector, recorte), mosaico));
  }

  return nms(filtrar(acumuladas, parametros), UMBRAL_IOU_NMS);
}

export function difuminar(
  imagen: ImagenRGBA,
  zonas: readonly Rect[],
  lienzo: Lienzo,
  parametros: ParametrosDifuminado,
): ImagenRGBA {
  return difuminarZonas(imagen, zonas, lienzo, parametros);
}

function copiar(imagen: ImagenRGBA): ImagenRGBA {
  return { ancho: imagen.ancho, alto: imagen.alto, datos: new Uint8ClampedArray(imagen.datos) };
}

async function codificarConTope(
  lienzo: Lienzo,
  imagen: ImagenRGBA,
  parametros: ParametrosDifuminado,
): Promise<{ archivo: Uint8Array; tipoMime: 'image/webp' | 'image/jpeg' }> {
  const calidades = [0.8, 0.7, 0.6];
  const tope = parametros.pesoObjetivoKb * 1024;
  let ultimo: Uint8Array | undefined;
  let tipoMime: 'image/webp' | 'image/jpeg' = 'image/webp';
  for (const calidad of calidades) {
    try {
      ultimo = await lienzo.codificar(imagen, 'webp', calidad);
      tipoMime = 'image/webp';
    } catch {
      ultimo = await lienzo.codificar(imagen, 'jpeg', calidad);
      tipoMime = 'image/jpeg';
    }
    if (ultimo.byteLength <= tope) break;
  }
  if (!ultimo || ultimo.byteLength === 0) throw new Error('codificacion vacia');
  return { archivo: ultimo, tipoMime };
}

/** Proceso completo; nunca lanza: devuelve un resultado. */
export async function procesarFoto(
  entrada: ImagenRGBA,
  deps: DependenciasProceso,
): Promise<ResultadoDifuminado> {
  let zonas: readonly Caja[];
  try {
    zonas = await detectarZonas(entrada, deps.detector, deps.parametros);
  } catch {
    return { estado: 'error', motivo: 'fallo_deteccion' };
  }

  try {
    const trabajo = copiar(entrada);
    const zonasVecino = deps.zonasVecino ?? [];
    difuminar(trabajo, [...zonas, ...zonasVecino], deps.lienzo, deps.parametros);
    const reducida = deps.lienzo.reducir(trabajo, deps.parametros.ladoMaxPx);
    const { archivo, tipoMime } = await codificarConTope(deps.lienzo, reducida, deps.parametros);
    return {
      estado: 'ok',
      archivo,
      tipoMime,
      zonasAuto: zonas.length,
      zonasVecino: zonasVecino.length,
      versionDetectores: deps.detector.version,
      placasBajoMeta: deps.placasBajoMeta === true,
    };
  } catch {
    return { estado: 'error', motivo: 'fallo_codificacion' };
  }
}

export function puedeSubirse(
  resultado: ResultadoDifuminado,
): resultado is Extract<ResultadoDifuminado, { estado: 'ok' }> {
  return resultado.estado === 'ok' && resultado.archivo.byteLength > 0;
}
