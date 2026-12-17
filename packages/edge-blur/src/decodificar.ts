import type { Caja } from './puertos.js';

const STRIDES = [8, 16, 32] as const;
export const LADO_CARAS = 640;
export const ANCHO_PLACAS = 320;
export const ALTO_PLACAS = 240;

const MIN_SIZES = [
  [10, 16, 24],
  [32, 48],
  [64, 96],
  [128, 192, 256],
] as const;
const STEPS = [8, 16, 32, 64] as const;
const VARIANCE = [0.1, 0.2] as const;

function mapas(ancho: number, alto: number): Array<readonly [number, number]> {
  const segundo: [number, number] = [
    Math.trunc(Math.trunc((alto + 1) / 2) / 2),
    Math.trunc(Math.trunc((ancho + 1) / 2) / 2),
  ];
  const tercero: [number, number] = [Math.trunc(segundo[0] / 2), Math.trunc(segundo[1] / 2)];
  const cuarto: [number, number] = [Math.trunc(tercero[0] / 2), Math.trunc(tercero[1] / 2)];
  const quinto: [number, number] = [Math.trunc(cuarto[0] / 2), Math.trunc(cuarto[1] / 2)];
  const sexto: [number, number] = [Math.trunc(quinto[0] / 2), Math.trunc(quinto[1] / 2)];
  return [tercero, cuarto, quinto, sexto];
}

function priorboxes(): Float32Array {
  const priors: number[] = [];
  const featureMaps = mapas(ANCHO_PLACAS, ALTO_PLACAS);
  for (let k = 0; k < featureMaps.length; k++) {
    const mapa = featureMaps[k];
    const minSizes = MIN_SIZES[k];
    const step = STEPS[k];
    if (!mapa || !minSizes || step === undefined) continue;
    const [fh, fw] = mapa;
    for (let i = 0; i < fh; i++) {
      for (let j = 0; j < fw; j++) {
        for (const minSize of minSizes) {
          priors.push(
            ((j + 0.5) * step) / ANCHO_PLACAS,
            ((i + 0.5) * step) / ALTO_PLACAS,
            minSize / ANCHO_PLACAS,
            minSize / ALTO_PLACAS,
          );
        }
      }
    }
  }
  return Float32Array.from(priors);
}

const PRIORS = priorboxes();

export interface SalidasYuNet {
  readonly [nombre: string]: { readonly data: unknown } | undefined;
}

function flotantes(salida: SalidasYuNet, nombre: string): Float32Array | undefined {
  const data = salida[nombre]?.data;
  return data instanceof Float32Array ? data : undefined;
}

/** Decodifica YuNet 2023mar (OpenCV FaceDetectorYN) y escala las cajas a la imagen recibida. */
export function decodificarCaras(salida: SalidasYuNet, ancho: number, alto: number): Caja[] {
  const sx = ancho / LADO_CARAS;
  const sy = alto / LADO_CARAS;
  const dets: Caja[] = [];
  for (const stride of STRIDES) {
    const cls = flotantes(salida, `cls_${stride}`);
    const obj = flotantes(salida, `obj_${stride}`);
    const bbox = flotantes(salida, `bbox_${stride}`);
    if (!cls || !obj || !bbox) continue;
    const cols = LADO_CARAS / stride;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(
        Math.min(1, Math.max(0, cls[i] ?? 0)) * Math.min(1, Math.max(0, obj[i] ?? 0)),
      );
      if (score < 0.01) continue;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = (col + (bbox[i * 4] ?? 0)) * stride;
      const cy = (row + (bbox[i * 4 + 1] ?? 0)) * stride;
      const w = Math.exp(bbox[i * 4 + 2] ?? 0) * stride;
      const h = Math.exp(bbox[i * 4 + 3] ?? 0) * stride;
      dets.push({
        x: (cx - w / 2) * sx,
        y: (cy - h / 2) * sy,
        ancho: w * sx,
        alto: h * sy,
        confianza: score,
        tipo: 'cara',
      });
    }
  }
  return dets;
}

export function decodificarPlacas(
  loc: Float32Array,
  conf: Float32Array,
  iouScores: Float32Array,
  ancho: number,
  alto: number,
): Caja[] {
  const escalaX = ancho / ANCHO_PLACAS;
  const escalaY = alto / ALTO_PLACAS;
  const dets: Caja[] = [];
  for (let i = 0; i < iouScores.length; i++) {
    let iouScore = iouScores[i] ?? 0;
    if (iouScore < 0) iouScore = 0;
    if (iouScore > 1) iouScore = 1;
    const score = Math.sqrt((conf[i * 2 + 1] ?? 0) * iouScore);
    if (score < 0.01) continue;
    const p = i * 4;
    const base = i * 14;
    const cx = PRIORS[p] ?? 0;
    const cy = PRIORS[p + 1] ?? 0;
    const sx = PRIORS[p + 2] ?? 0;
    const sy = PRIORS[p + 3] ?? 0;
    const xs = [4, 6, 10, 12].map(
      (off) => (cx + (loc[base + off] ?? 0) * VARIANCE[0] * sx) * ANCHO_PLACAS,
    );
    const ys = [5, 7, 11, 13].map(
      (off) => (cy + (loc[base + off] ?? 0) * VARIANCE[0] * sy) * ALTO_PLACAS,
    );
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    dets.push({
      x: minX * escalaX,
      y: minY * escalaY,
      ancho: (maxX - minX) * escalaX,
      alto: (maxY - minY) * escalaY,
      confianza: score,
      tipo: 'placa',
    });
  }
  return dets;
}

/** Descarta cajas fuera de la imagen o tan grandes que no pueden ser una cara o una placa. */
export function cajaUtil(caja: Caja, ancho: number, alto: number): boolean {
  const x0 = Math.max(0, caja.x);
  const y0 = Math.max(0, caja.y);
  const x1 = Math.min(ancho, caja.x + caja.ancho);
  const y1 = Math.min(alto, caja.y + caja.alto);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const area = Math.max(1, caja.ancho * caja.alto);
  if (inter / area < 0.6) return false;
  if (inter > ancho * alto * 0.25 && caja.confianza < 0.8) return false;
  return caja.ancho > 1 && caja.alto > 1;
}

export function recortarCaja(caja: Caja, ancho: number, alto: number): Caja {
  const x = Math.max(0, caja.x);
  const y = Math.max(0, caja.y);
  return {
    ...caja,
    x,
    y,
    ancho: Math.min(ancho, caja.x + caja.ancho) - x,
    alto: Math.min(alto, caja.y + caja.alto) - y,
  };
}

export function filtrarCajas(cajas: readonly Caja[], ancho: number, alto: number): Caja[] {
  return cajas
    .filter((caja) => cajaUtil(caja, ancho, alto))
    .map((caja) => recortarCaja(caja, ancho, alto));
}
