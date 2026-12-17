/**
 * Decodificador mínimo de LPD-YuNet (OpenCV Zoo), para la muestra de T043.
 * Entrada fija del ONNX 2023mar: 1×3×240×320, float32 BGR sin escala.
 */
import * as ort from 'onnxruntime-node';

export interface CajaPlaca {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
  readonly confianza: number;
}

const ANCHO = 320;
const ALTO = 240;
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
  const featureMaps = mapas(ANCHO, ALTO);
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
            ((j + 0.5) * step) / ANCHO,
            ((i + 0.5) * step) / ALTO,
            minSize / ANCHO,
            minSize / ALTO,
          );
        }
      }
    }
  }
  return Float32Array.from(priors);
}

const PRIORS = priorboxes();

function iou(a: CajaPlaca, b: CajaPlaca): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.ancho, b.x + b.ancho);
  const y2 = Math.min(a.y + a.alto, b.y + b.alto);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.ancho * a.alto + b.ancho * b.alto - inter;
  return union <= 0 ? 0 : inter / union;
}

function nms(cajas: CajaPlaca[], umbral: number): CajaPlaca[] {
  const orden = [...cajas].sort((a, b) => b.confianza - a.confianza);
  const keep: CajaPlaca[] = [];
  for (const caja of orden) {
    if (keep.every((previa) => iou(previa, caja) <= umbral)) keep.push(caja);
  }
  return keep;
}

/** `rgb` es RGB empaquetado del tamaño original; se reescala a 320×240. */
export function tensorDesdeRgb(
  rgb: Uint8Array,
  ancho: number,
  alto: number,
): { tensor: ort.Tensor; escalaX: number; escalaY: number } {
  const datos = new Float32Array(3 * ALTO * ANCHO);
  for (let y = 0; y < ALTO; y++) {
    const sy = Math.min(alto - 1, Math.floor(((y + 0.5) * alto) / ALTO));
    for (let x = 0; x < ANCHO; x++) {
      const sx = Math.min(ancho - 1, Math.floor(((x + 0.5) * ancho) / ANCHO));
      const si = (sy * ancho + sx) * 3;
      const di = y * ANCHO + x;
      datos[di] = rgb[si + 2] ?? 0;
      datos[ALTO * ANCHO + di] = rgb[si + 1] ?? 0;
      datos[2 * ALTO * ANCHO + di] = rgb[si] ?? 0;
    }
  }
  return {
    tensor: new ort.Tensor('float32', datos, [1, 3, ALTO, ANCHO]),
    escalaX: ancho / ANCHO,
    escalaY: alto / ALTO,
  };
}

export async function detectarPlacas(
  sesion: ort.InferenceSession,
  rgb: Uint8Array,
  ancho: number,
  alto: number,
  umbral: number,
): Promise<CajaPlaca[]> {
  const { tensor, escalaX, escalaY } = tensorDesdeRgb(rgb, ancho, alto);
  const salida = await sesion.run({ input: tensor });
  const loc = salida.loc?.data as Float32Array;
  const conf = salida.conf?.data as Float32Array;
  const iouScores = salida.iou?.data as Float32Array;
  const n = iouScores.length;
  const dets: CajaPlaca[] = [];
  for (let i = 0; i < n; i++) {
    let iouScore = iouScores[i] ?? 0;
    if (iouScore < 0) iouScore = 0;
    if (iouScore > 1) iouScore = 1;
    const score = Math.sqrt((conf[i * 2 + 1] ?? 0) * iouScore);
    if (score < umbral) continue;
    const p = i * 4;
    const base = i * 14;
    const cx = PRIORS[p] ?? 0;
    const cy = PRIORS[p + 1] ?? 0;
    const sx = PRIORS[p + 2] ?? 0;
    const sy = PRIORS[p + 3] ?? 0;
    const xs = [4, 6, 10, 12].map(
      (off) => (cx + (loc[base + off] ?? 0) * VARIANCE[0] * sx) * ANCHO,
    );
    const ys = [5, 7, 11, 13].map((off) => (cy + (loc[base + off] ?? 0) * VARIANCE[0] * sy) * ALTO);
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
    });
  }
  return nms(dets, 0.3);
}
