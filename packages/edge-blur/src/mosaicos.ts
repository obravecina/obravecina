import type { Caja, ImagenRGBA } from './puertos.js';
import { aCoordenadasOriginales } from './cajas.js';

/** Lado de cada mosaico (D-32). */
export const LADO_MOSAICO_PX = 640;
/** Traslape entre mosaicos vecinos (D-32). */
export const TRASLAPE_MOSAICO = 0.25;

export interface Mosaico {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

function origenes(tamano: number, lado: number, paso: number): number[] {
  if (tamano <= lado) return [0];
  const xs: number[] = [];
  for (let x = 0; x + lado < tamano; x += paso) xs.push(x);
  const ultimo = tamano - lado;
  if (xs[xs.length - 1] !== ultimo) xs.push(ultimo);
  return xs;
}

/** Mosaicos de 640 px con 25% de traslape que cubren toda la foto (FR-003). */
export function generarMosaicos(ancho: number, alto: number): readonly Mosaico[] {
  const lado = LADO_MOSAICO_PX;
  const paso = Math.max(1, Math.round(lado * (1 - TRASLAPE_MOSAICO)));
  const xs = origenes(ancho, lado, paso);
  const ys = origenes(alto, lado, paso);
  const mosaicos: Mosaico[] = [];
  for (const y of ys) {
    for (const x of xs) {
      mosaicos.push({
        x,
        y,
        ancho: Math.min(lado, ancho - x),
        alto: Math.min(lado, alto - y),
      });
    }
  }
  return mosaicos;
}

export function extraerMosaico(imagen: ImagenRGBA, mosaico: Mosaico): ImagenRGBA {
  const datos = new Uint8ClampedArray(mosaico.ancho * mosaico.alto * 4);
  for (let y = 0; y < mosaico.alto; y++) {
    const origen = ((mosaico.y + y) * imagen.ancho + mosaico.x) * 4;
    datos.set(imagen.datos.subarray(origen, origen + mosaico.ancho * 4), y * mosaico.ancho * 4);
  }
  return { ancho: mosaico.ancho, alto: mosaico.alto, datos };
}

export function cajasDelMosaico(cajas: readonly Caja[], mosaico: Mosaico): Caja[] {
  return cajas.map((caja) => aCoordenadasOriginales(caja, mosaico.x, mosaico.y));
}

/** Reduce manteniendo proporción; las cajas se reescalan al volver (D-32). */
export function reducirParaDeteccion(imagen: ImagenRGBA, ladoMayor: number): ImagenRGBA {
  const lado = Math.max(imagen.ancho, imagen.alto);
  if (lado <= ladoMayor) return imagen;
  const escala = ladoMayor / lado;
  const ancho = Math.max(1, Math.round(imagen.ancho * escala));
  const alto = Math.max(1, Math.round(imagen.alto * escala));
  const datos = new Uint8ClampedArray(ancho * alto * 4);
  for (let y = 0; y < alto; y++) {
    const sy = Math.min(imagen.alto - 1, Math.floor((y + 0.5) / escala));
    for (let x = 0; x < ancho; x++) {
      const sx = Math.min(imagen.ancho - 1, Math.floor((x + 0.5) / escala));
      const si = (sy * imagen.ancho + sx) * 4;
      const di = (y * ancho + x) * 4;
      datos[di] = imagen.datos[si] ?? 0;
      datos[di + 1] = imagen.datos[si + 1] ?? 0;
      datos[di + 2] = imagen.datos[si + 2] ?? 0;
      datos[di + 3] = imagen.datos[si + 3] ?? 0;
    }
  }
  return { ancho, alto, datos };
}

export function reescalarCajas(
  cajas: readonly Caja[],
  desdeAncho: number,
  desdeAlto: number,
  haciaAncho: number,
  haciaAlto: number,
): Caja[] {
  if (desdeAncho === haciaAncho && desdeAlto === haciaAlto) return [...cajas];
  const sx = haciaAncho / desdeAncho;
  const sy = haciaAlto / desdeAlto;
  return cajas.map((caja) => ({
    ...caja,
    x: caja.x * sx,
    y: caja.y * sy,
    ancho: caja.ancho * sx,
    alto: caja.alto * sy,
  }));
}
