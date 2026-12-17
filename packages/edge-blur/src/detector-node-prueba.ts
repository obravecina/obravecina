import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ort from 'onnxruntime-node';
import {
  ALTO_PLACAS,
  ANCHO_PLACAS,
  decodificarCaras,
  decodificarPlacas,
  filtrarCajas,
  LADO_CARAS,
} from './decodificar.js';
import { versionDetectores } from './manifiesto.js';
import type { Caja, Detector, ImagenRGBA, TipoZona } from './puertos.js';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const MODELOS = join(RAIZ, 'apps/web/public/modelos');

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

/** Detector de prueba con los ONNX vigentes. El teléfono usa el mismo cálculo en el Worker. */
export class DetectorNodePrueba implements Detector {
  readonly version = versionDetectores();

  constructor(
    private readonly caras: ort.InferenceSession,
    private readonly placas: ort.InferenceSession,
  ) {}

  async detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    const cajas = tipo === 'cara' ? await this.carasEn(imagen) : await this.placasEn(imagen);
    return filtrarCajas(cajas, imagen.ancho, imagen.alto);
  }

  private async carasEn(imagen: ImagenRGBA): Promise<Caja[]> {
    const salida = await this.caras.run({ input: tensorBgr(imagen, LADO_CARAS, LADO_CARAS) });
    return decodificarCaras(salida, imagen.ancho, imagen.alto);
  }

  private async placasEn(imagen: ImagenRGBA): Promise<Caja[]> {
    const salida = await this.placas.run({
      input: tensorBgr(imagen, ANCHO_PLACAS, ALTO_PLACAS),
    });
    const loc = salida.loc?.data as Float32Array;
    const conf = salida.conf?.data as Float32Array;
    const iou = salida.iou?.data as Float32Array;
    return decodificarPlacas(loc, conf, iou, imagen.ancho, imagen.alto);
  }
}

let sesiones: Promise<DetectorNodePrueba> | undefined;

export function detectorNodePrueba(): Promise<DetectorNodePrueba> {
  sesiones ??= (async () => {
    const caras = await ort.InferenceSession.create(join(MODELOS, 'caras-2023mar.onnx'));
    const placas = await ort.InferenceSession.create(join(MODELOS, 'placas-2023mar.onnx'));
    readFileSync(join(MODELOS, 'caras-2023mar.onnx'));
    return new DetectorNodePrueba(caras, placas);
  })();
  return sesiones;
}
