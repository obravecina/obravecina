import { aplicarMargen } from './cajas.js';
import type { ImagenRGBA, Lienzo, Rect } from './puertos.js';

export interface ParametrosTratamiento {
  readonly margenPct: number;
}

/** Pixelado `max(8 px, lado/8)` y desenfoque `max(6 px, lado/10)` (D-33). */
export function bloquePixelado(lado: number): number {
  return Math.max(8, lado / 8);
}

export function radioDesenfoque(lado: number): number {
  return Math.max(6, lado / 10);
}

export function difuminarZonas(
  imagen: ImagenRGBA,
  zonas: readonly Rect[],
  lienzo: Lienzo,
  parametros: ParametrosTratamiento,
): ImagenRGBA {
  for (const zona of zonas) {
    const area = aplicarMargen(zona, parametros.margenPct, imagen.ancho, imagen.alto);
    if (area.ancho <= 0 || area.alto <= 0) continue;
    const lado = Math.max(area.ancho, area.alto);
    lienzo.pixelar(imagen, area, bloquePixelado(lado));
    lienzo.desenfocar(imagen, area, radioDesenfoque(lado));
  }
  return imagen;
}
