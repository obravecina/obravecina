import {
  ALTO_PLACAS,
  ANCHO_PLACAS,
  decodificarCaras,
  decodificarPlacas,
  filtrarCajas,
  LADO_CARAS,
  modelosVigentes,
  procesarFoto,
  versionDetectores,
  type Caja,
  type Detector,
  type ImagenRGBA,
  type ParametrosDifuminado,
  type ResultadoDifuminado,
  type TipoZona,
} from '@obravecina/edge-blur';
import * as ort from 'onnxruntime-web';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import { LienzoOffscreen } from './lienzo-offscreen.js';

ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
ort.env.wasm.numThreads = self.crossOriginIsolated
  ? Math.min(4, navigator.hardwareConcurrency || 1)
  : 1;
ort.env.wasm.simd = true;

export type PedidoWorker =
  | { readonly tipo: 'preparar'; readonly id: number }
  | {
      readonly tipo: 'procesar';
      readonly id: number;
      readonly ancho: number;
      readonly alto: number;
      readonly datos: Uint8ClampedArray;
      readonly parametros: ParametrosDifuminado;
      readonly placasBajoMeta: boolean;
    };

export type RespuestaWorker =
  | { readonly tipo: 'listo'; readonly id: number }
  | { readonly tipo: 'progreso'; readonly id: number; readonly valor: number }
  | { readonly tipo: 'resultado'; readonly id: number; readonly resultado: ResultadoDifuminado };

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

async function huella(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function modeloVerificado(archivo: string, sha256: string): Promise<Uint8Array> {
  const url = new URL(`/modelos/${archivo}`, self.location.origin);
  if (url.origin !== self.location.origin) throw new Error('origen');
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error('modelo');
  const bytes = await respuesta.arrayBuffer();
  if ((await huella(bytes)) !== sha256) throw new Error('huella');
  return new Uint8Array(bytes);
}

async function sesion(bytes: Uint8Array): Promise<ort.InferenceSession> {
  const opciones: ort.InferenceSession.SessionOptions = {
    executionProviders: navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'],
  };
  try {
    return await ort.InferenceSession.create(bytes, opciones);
  } catch {
    return await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  }
}

class DetectorWeb implements Detector {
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

let detector: Promise<DetectorWeb> | undefined;

function cargar(): Promise<DetectorWeb> {
  detector ??= (async () => {
    const caras = modelosVigentes.find((m) => m.nombre === 'caras');
    const placas = modelosVigentes.find((m) => m.nombre === 'placas');
    if (!caras || !placas) throw new Error('manifiesto');
    const [bytesCaras, bytesPlacas] = await Promise.all([
      modeloVerificado(caras.archivo, caras.sha256),
      modeloVerificado(placas.archivo, placas.sha256),
    ]);
    return new DetectorWeb(await sesion(bytesCaras), await sesion(bytesPlacas));
  })().catch((error: unknown) => {
    detector = undefined;
    throw error;
  });
  return detector;
}

self.onmessage = (evento: MessageEvent<PedidoWorker>) => {
  const pedido = evento.data;
  void (async () => {
    if (pedido.tipo === 'preparar') {
      try {
        await cargar();
        const respuesta: RespuestaWorker = { tipo: 'listo', id: pedido.id };
        self.postMessage(respuesta);
      } catch {
        const respuesta: RespuestaWorker = {
          tipo: 'resultado',
          id: pedido.id,
          resultado: { estado: 'error', motivo: 'modelo_no_carga' },
        };
        self.postMessage(respuesta);
      }
      return;
    }

    const avisar = (valor: number) => {
      const progreso: RespuestaWorker = { tipo: 'progreso', id: pedido.id, valor };
      self.postMessage(progreso);
    };
    avisar(5);
    let modelo: DetectorWeb;
    try {
      modelo = await cargar();
    } catch (error) {
      const motivo =
        error instanceof Error && error.message === 'huella'
          ? 'huella_invalida'
          : 'modelo_no_carga';
      const respuesta: RespuestaWorker = {
        tipo: 'resultado',
        id: pedido.id,
        resultado: { estado: 'error', motivo },
      };
      self.postMessage(respuesta);
      return;
    }
    avisar(25);
    const imagen: ImagenRGBA = {
      ancho: pedido.ancho,
      alto: pedido.alto,
      datos: pedido.datos,
    };
    const resultado = await procesarFoto(imagen, {
      detector: modelo,
      lienzo: new LienzoOffscreen(),
      parametros: pedido.parametros,
      placasBajoMeta: pedido.placasBajoMeta,
    });
    avisar(100);
    const respuesta: RespuestaWorker = { tipo: 'resultado', id: pedido.id, resultado };
    self.postMessage(respuesta);
  })();
};
