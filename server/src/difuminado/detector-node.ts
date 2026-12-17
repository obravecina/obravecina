import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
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
  modelosVigentes,
  versionDetectores,
  type Caja,
  type Detector,
  type ImagenRGBA,
  type TipoZona,
} from '@obravecina/edge-blur';

/**
 * Detector del servidor (T034; D-30). Usa los mismos ONNX y el mismo manifiesto que el
 * teléfono, con `onnxruntime-node`. La huella se verifica antes de cargar cada modelo.
 */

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

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Carpeta de los ONNX vigentes. En Amplify quedan bajo el estático de la PWA. */
export function directorioModelos(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const pedido = entorno['OBRAVECINA_MODELOS'];
  if (pedido) return pedido;
  const aqui = dirname(fileURLToPath(import.meta.url));
  const candidatos = [
    join(process.cwd(), 'apps/web/public/modelos'),
    join(process.cwd(), 'modelos'),
    join(aqui, '../../apps/web/public/modelos'),
    join(aqui, '../../../apps/web/public/modelos'),
    join(aqui, '../apps/web/dist/modelos'),
    join(process.cwd(), 'apps/web/dist/modelos'),
  ];
  for (const dir of candidatos) {
    if (existsSync(join(dir, 'caras-2023mar.onnx'))) return dir;
  }
  return candidatos[0] ?? join(process.cwd(), 'apps/web/public/modelos');
}

async function sesionVerificada(
  dir: string,
  nombre: 'caras' | 'placas',
): Promise<ort.InferenceSession> {
  const modelo = modelosVigentes.find((m) => m.nombre === nombre);
  if (!modelo) throw new Error('manifiesto');
  const ruta = join(dir, modelo.archivo);
  const bytes = readFileSync(ruta);
  if (sha256Hex(bytes) !== modelo.sha256) throw new Error('huella_invalida');
  return ort.InferenceSession.create(bytes);
}

export class DetectorNode implements Detector {
  readonly version = versionDetectores();

  constructor(
    private readonly caras: ort.InferenceSession,
    private readonly placas: ort.InferenceSession,
  ) {}

  async detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    if (tipo === 'cara') {
      const salida = await this.caras.run({ input: tensorBgr(imagen, LADO_CARAS, LADO_CARAS) });
      return filtrarCajas(
        decodificarCaras(salida, imagen.ancho, imagen.alto),
        imagen.ancho,
        imagen.alto,
      );
    }
    const salida = await this.placas.run({
      input: tensorBgr(imagen, ANCHO_PLACAS, ALTO_PLACAS),
    });
    const loc = salida.loc?.data as Float32Array;
    const conf = salida.conf?.data as Float32Array;
    const iou = salida.iou?.data as Float32Array;
    return filtrarCajas(
      decodificarPlacas(loc, conf, iou, imagen.ancho, imagen.alto),
      imagen.ancho,
      imagen.alto,
    );
  }
}

let detector: Promise<DetectorNode> | undefined;

/** Carga los modelos una vez y los reutiliza entre fotos. */
export function crearDetectorNode(dir = directorioModelos()): Promise<DetectorNode> {
  detector ??= (async () => {
    const [caras, placas] = await Promise.all([
      sesionVerificada(dir, 'caras'),
      sesionVerificada(dir, 'placas'),
    ]);
    return new DetectorNode(caras, placas);
  })().catch((error: unknown) => {
    detector = undefined;
    throw error;
  });
  return detector;
}
