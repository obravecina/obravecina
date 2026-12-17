/** Puertos de `@obravecina/edge-blur` (contracts/edge-blur.md). Sin SDK de nube. */

export type TipoZona = 'cara' | 'placa';

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  confianza: number;
  tipo: TipoZona;
}

export interface Rect {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface ImagenRGBA {
  ancho: number;
  alto: number;
  datos: Uint8ClampedArray;
}

export interface Detector {
  readonly version: string;
  detectar(imagen: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]>;
}

export interface Lienzo {
  pixelar(imagen: ImagenRGBA, zona: Rect, bloque: number): void;
  desenfocar(imagen: ImagenRGBA, zona: Rect, radio: number): void;
  reducir(imagen: ImagenRGBA, ladoMayor: number): ImagenRGBA;
  codificar(imagen: ImagenRGBA, formato: 'webp' | 'jpeg', calidad: number): Promise<Uint8Array>;
}
