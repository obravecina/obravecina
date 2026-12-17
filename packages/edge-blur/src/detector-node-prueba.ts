import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';
import { versionDetectores } from './manifiesto.js';
import type { Caja, Detector, ImagenRGBA, TipoZona } from './puertos.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const MODELOS = join(RAIZ, 'apps/web/public/modelos');

const STRIDES = [8, 16, 32] as const;
const LADO_CARAS = 640;

const ANCHO_PLACAS = 320;
const ALTO_PLACAS = 240;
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

function tensorBgr(imagen: ImagenRGBA, ancho: number, alto: number): ort.Tensor {
  const datos = new Float32Array(3 * ancho * alto);
  for (let y = 0; y < alto; y++) {
    const sy = Math.min(imagen.alto - 1, Math.floor(((y + 0.5) * imagen.alto) / alto));
    for (let x = 0; x < ancho; x++) {
      const sx = Math.min(imagen.ancho - 1, Math.floor(((x + 0.5) * imagen.ancho) / ancho));
      const si = (sy * imagen.ancho + sx) * 4;
      const di = y * ancho + x;
      datos[di] = imagen.datos[si + 2] ?? 0;
      datos[ancho * alto + di] = imagen.datos[si + 1] ?? 0;
      datos[2 * ancho * alto + di] = imagen.datos[si] ?? 0;
    }
  }
  return new ort.Tensor('float32', datos, [1, 3, alto, ancho]);
}

function cajaUtil(caja: Caja, ancho: number, alto: number): boolean {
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

function recortar(caja: Caja, ancho: number, alto: number): Caja {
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

/** Detector de prueba con los ONNX vigentes. El teléfono usa el mismo cálculo en el Worker. */
export class DetectorNodePrueba implements Detector {
  readonly version = versionDetectores();

  constructor(
    private readonly caras: ort.InferenceSession,
    private readonly placas: ort.InferenceSession,
  ) {}

  async detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    const cajas = tipo === 'cara' ? await this.carasEn(imagen) : await this.placasEn(imagen);
    return cajas
      .filter((caja) => cajaUtil(caja, imagen.ancho, imagen.alto))
      .map((caja) => recortar(caja, imagen.ancho, imagen.alto));
  }

  private async carasEn(imagen: ImagenRGBA): Promise<Caja[]> {
    const salida = await this.caras.run({ input: tensorBgr(imagen, LADO_CARAS, LADO_CARAS) });
    const sx = imagen.ancho / LADO_CARAS;
    const sy = imagen.alto / LADO_CARAS;
    const dets: Caja[] = [];
    for (const stride of STRIDES) {
      const cls = salida[`cls_${stride}`]?.data as Float32Array;
      const obj = salida[`obj_${stride}`]?.data as Float32Array;
      const bbox = salida[`bbox_${stride}`]?.data as Float32Array;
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

  private async placasEn(imagen: ImagenRGBA): Promise<Caja[]> {
    const salida = await this.placas.run({
      input: tensorBgr(imagen, ANCHO_PLACAS, ALTO_PLACAS),
    });
    const loc = salida.loc?.data as Float32Array;
    const conf = salida.conf?.data as Float32Array;
    const iouScores = salida.iou?.data as Float32Array;
    const escalaX = imagen.ancho / ANCHO_PLACAS;
    const escalaY = imagen.alto / ALTO_PLACAS;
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
}

let sesiones: Promise<DetectorNodePrueba> | undefined;

export function detectorNodePrueba(): Promise<DetectorNodePrueba> {
  sesiones ??= (async () => {
    const caras = await ort.InferenceSession.create(join(MODELOS, 'caras-2023mar.onnx'));
    const placas = await ort.InferenceSession.create(join(MODELOS, 'placas-2023mar.onnx'));
    // Los bytes se leen para fallar pronto si el archivo no está.
    readFileSync(join(MODELOS, 'caras-2023mar.onnx'));
    return new DetectorNodePrueba(caras, placas);
  })();
  return sesiones;
}
