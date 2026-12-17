import type { ImagenRGBA, Lienzo, Rect } from '@obravecina/edge-blur';

/** Lienzo del teléfono: pixelado y desenfoque sobre el búfer, y codificación con OffscreenCanvas. */
export class LienzoOffscreen implements Lienzo {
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
        imagen.datos[i] = Math.round(sr / Math.max(1, n));
        imagen.datos[i + 1] = Math.round(sg / Math.max(1, n));
        imagen.datos[i + 2] = Math.round(sb / Math.max(1, n));
      }
    }
  }

  reducir(imagen: ImagenRGBA, ladoMayor: number): ImagenRGBA {
    const lado = Math.max(imagen.ancho, imagen.alto);
    if (lado <= ladoMayor) return imagen;
    const escala = ladoMayor / lado;
    const ancho = Math.max(1, Math.round(imagen.ancho * escala));
    const alto = Math.max(1, Math.round(imagen.alto * escala));
    const origen = new OffscreenCanvas(imagen.ancho, imagen.alto);
    const ctxOrigen = origen.getContext('2d');
    if (!ctxOrigen) throw new Error('lienzo');
    const copia = new Uint8ClampedArray(imagen.datos.length);
    copia.set(imagen.datos);
    ctxOrigen.putImageData(new ImageData(copia, imagen.ancho, imagen.alto), 0, 0);
    const destino = new OffscreenCanvas(ancho, alto);
    const ctx = destino.getContext('2d');
    if (!ctx) throw new Error('lienzo');
    ctx.drawImage(origen, 0, 0, ancho, alto);
    const leido = ctx.getImageData(0, 0, ancho, alto);
    return { ancho, alto, datos: leido.data };
  }

  async codificar(
    imagen: ImagenRGBA,
    formato: 'webp' | 'jpeg',
    calidad: number,
  ): Promise<Uint8Array> {
    const lienzo = new OffscreenCanvas(imagen.ancho, imagen.alto);
    const ctx = lienzo.getContext('2d');
    if (!ctx) throw new Error('lienzo');
    const copia = new Uint8ClampedArray(imagen.datos.length);
    copia.set(imagen.datos);
    ctx.putImageData(new ImageData(copia, imagen.ancho, imagen.alto), 0, 0);
    const tipo = formato === 'webp' ? 'image/webp' : 'image/jpeg';
    const blob = await lienzo.convertToBlob({ type: tipo, quality: calidad });
    if (formato === 'webp' && blob.type !== 'image/webp') throw new Error('webp');
    return new Uint8Array(await blob.arrayBuffer());
  }
}
