import { numeroVigente } from '@obravecina/domain';
import type { ParametrosDifuminado, Rect, ResultadoDifuminado } from '@obravecina/edge-blur';
import type { PedidoWorker, RespuestaWorker } from '../workers/difuminado.worker.js';

let worker: Worker | undefined;
let siguiente = 1;

function obtenerWorker(): Worker {
  worker ??= new Worker(new URL('../workers/difuminado.worker.ts', import.meta.url), {
    type: 'module',
  });
  return worker;
}

function parametrosVigentes(): ParametrosDifuminado {
  return {
    margenPct: numeroVigente('difuminado.margen_pct'),
    ladoMaxPx: numeroVigente('difuminado.lado_max_px'),
    pesoObjetivoKb: numeroVigente('difuminado.peso_objetivo_kb'),
    umbralCaras: numeroVigente('difuminado.umbral_caras'),
    umbralPlacas: numeroVigente('difuminado.umbral_placas'),
  };
}

async function rgbaDe(
  foto: Blob,
): Promise<{ ancho: number; alto: number; datos: Uint8ClampedArray }> {
  const bitmap = await createImageBitmap(foto);
  try {
    const lienzo = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('lienzo');
    ctx.drawImage(bitmap, 0, 0);
    const imagen = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return { ancho: bitmap.width, alto: bitmap.height, datos: imagen.data };
  } finally {
    bitmap.close();
  }
}

function pedir(
  mensaje: PedidoWorker,
  alProgreso?: (valor: number) => void,
): Promise<ResultadoDifuminado | undefined> {
  const actual = obtenerWorker();
  return new Promise((resolver) => {
    const escuchar = (evento: MessageEvent<RespuestaWorker>) => {
      const respuesta = evento.data;
      if (respuesta.id !== mensaje.id) return;
      if (respuesta.tipo === 'progreso') {
        alProgreso?.(respuesta.valor);
        return;
      }
      actual.removeEventListener('message', escuchar);
      if (respuesta.tipo === 'listo') resolver(undefined);
      else resolver(respuesta.resultado);
    };
    actual.addEventListener('message', escuchar);
    actual.postMessage(mensaje);
  });
}

/** Carga los modelos una vez, mientras la cámara todavía tiene red. */
export async function prepararDifuminado(): Promise<void> {
  const id = siguiente++;
  const resultado = await pedir({ tipo: 'preparar', id });
  if (resultado)
    throw new Error(resultado.estado === 'error' ? resultado.motivo : 'modelo_no_carga');
}

/** Proceso completo en el Worker. Nunca lanza: si falla, el resultado es error. */
export async function procesarFotoTelefono(
  foto: Blob,
  opciones: {
    readonly placasBajoMeta?: boolean;
    readonly zonasVecino?: readonly Rect[];
    readonly alProgreso?: (valor: number) => void;
  } = {},
): Promise<ResultadoDifuminado> {
  try {
    const imagen = await rgbaDe(foto);
    const id = siguiente++;
    const datos = imagen.datos;
    const pedido: PedidoWorker = {
      tipo: 'procesar',
      id,
      ancho: imagen.ancho,
      alto: imagen.alto,
      datos,
      parametros: parametrosVigentes(),
      placasBajoMeta: opciones.placasBajoMeta === true,
      ...(opciones.zonasVecino && opciones.zonasVecino.length > 0
        ? { zonasVecino: opciones.zonasVecino }
        : {}),
    };
    const resultado = await new Promise<ResultadoDifuminado>((resolver) => {
      const actual = obtenerWorker();
      const escuchar = (evento: MessageEvent<RespuestaWorker>) => {
        const respuesta = evento.data;
        if (respuesta.id !== id) return;
        if (respuesta.tipo === 'progreso') {
          opciones.alProgreso?.(respuesta.valor);
          return;
        }
        actual.removeEventListener('message', escuchar);
        if (respuesta.tipo === 'resultado') resolver(respuesta.resultado);
        else resolver({ estado: 'error', motivo: 'fallo_deteccion' });
      };
      actual.addEventListener('message', escuchar);
      actual.postMessage(pedido, [datos.buffer]);
    });
    return resultado;
  } catch {
    return { estado: 'error', motivo: 'fallo_deteccion' };
  }
}
