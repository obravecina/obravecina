import sharp from 'sharp';
import type { ImagenRGBA, Lienzo, Rect } from '@obravecina/edge-blur';

/**
 * Lienzo del servidor con sharp (T034; D-33, FR-011). Decodifica a píxeles (orientación
 * aplicada) y vuelve a codificar sin metadatos. Pixelar y desenfocar trabajan sobre RGBA.
 */

export async function rgbaDesdeBytes(bytes: Uint8Array): Promise<ImagenRGBA> {
  const { data, info } = await sharp(Buffer.from(bytes))
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { ancho: info.width, alto: info.height, datos: new Uint8ClampedArray(data) };
}

export class LienzoSharp implements Lienzo {
  pixelar(imagen: ImagenRGBA, zona: Rect, bloque: number): void {
    const x0 = Math.max(0, Math.floor(zona.x));
    const y0 = Math.max(0, Math.floor(zona.y));
    const x1 = Math.min(imagen.ancho, Math.ceil(zona.x + zona.ancho));
    const y1 = Math.min(imagen.alto, Math.ceil(zona.y + zona.alto));
    const paso = Math.max(1, Math.round(bloque));
    for (let y = y0; y < y1; y += paso) {
      for (let x = x0; x < x1; x += paso) {
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        const yb = Math.min(y1, y + paso);
        const xb = Math.min(x1, x + paso);
        for (let py = y; py < yb; py++) {
          for (let px = x; px < xb; px++) {
            const i = (py * imagen.ancho + px) * 4;
            r += imagen.datos[i] ?? 0;
            g += imagen.datos[i + 1] ?? 0;
            b += imagen.datos[i + 2] ?? 0;
            n++;
          }
        }
        if (n === 0) continue;
        r = Math.round(r / n);
        g = Math.round(g / n);
        b = Math.round(b / n);
        for (let py = y; py < yb; py++) {
          for (let px = x; px < xb; px++) {
            const i = (py * imagen.ancho + px) * 4;
            imagen.datos[i] = r;
            imagen.datos[i + 1] = g;
            imagen.datos[i + 2] = b;
          }
        }
      }
    }
  }

  desenfocar(imagen: ImagenRGBA, zona: Rect, radio: number): void {
    const r = Math.max(1, Math.round(radio));
    const x0 = Math.max(0, Math.floor(zona.x));
    const y0 = Math.max(0, Math.floor(zona.y));
    const x1 = Math.min(imagen.ancho, Math.ceil(zona.x + zona.ancho));
    const y1 = Math.min(imagen.alto, Math.ceil(zona.y + zona.alto));
    const copia = new Uint8ClampedArray(imagen.datos);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let n = 0;
        for (let dy = -r; dy <= r; dy++) {
          const py = y + dy;
          if (py < 0 || py >= imagen.alto) continue;
          for (let dx = -r; dx <= r; dx++) {
            const px = x + dx;
            if (px < 0 || px >= imagen.ancho) continue;
            const i = (py * imagen.ancho + px) * 4;
            sr += copia[i] ?? 0;
            sg += copia[i + 1] ?? 0;
            sb += copia[i + 2] ?? 0;
            n++;
          }
        }
        const i = (y * imagen.ancho + x) * 4;
        imagen.datos[i] = Math.round(sr / n);
        imagen.datos[i + 1] = Math.round(sg / n);
        imagen.datos[i + 2] = Math.round(sb / n);
      }
    }
  }

  reducir(imagen: ImagenRGBA, ladoMayor: number): ImagenRGBA {
    const lado = Math.max(imagen.ancho, imagen.alto);
    if (lado <= ladoMayor) return imagen;
    const escala = ladoMayor / lado;
    const ancho = Math.max(1, Math.round(imagen.ancho * escala));
    const alto = Math.max(1, Math.round(imagen.alto * escala));
    const datos = new Uint8ClampedArray(ancho * alto * 4);
    for (let y = 0; y < alto; y++) {
      const sy = Math.min(imagen.alto - 1, Math.floor(y / escala));
      for (let x = 0; x < ancho; x++) {
        const sx = Math.min(imagen.ancho - 1, Math.floor(x / escala));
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

  async codificar(
    imagen: ImagenRGBA,
    formato: 'webp' | 'jpeg',
    calidad: number,
  ): Promise<Uint8Array> {
    const base = sharp(Buffer.from(imagen.datos), {
      raw: { width: imagen.ancho, height: imagen.alto, channels: 4 },
    });
    const calidadEntera = Math.round(calidad * 100);
    // Sin withMetadata(): la nueva codificación no copia EXIF, XMP ni IPTC (FR-011).
    const buf =
      formato === 'webp'
        ? await base.webp({ quality: calidadEntera }).toBuffer()
        : await base.jpeg({ quality: calidadEntera }).toBuffer();
    return new Uint8Array(buf);
  }
}
