import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ReductorImagenesFalso, ReductorImagenesSharp } from './reductor-sharp.js';

/** FR-018, D-96, principio I: versiones livianas WebP, sin metadatos y sin agrandar. */
async function jpegConExif(ancho: number, alto: number): Promise<Uint8Array> {
  const buffer = await sharp({
    create: { width: ancho, height: alto, channels: 3, background: { r: 200, g: 120, b: 40 } },
  })
    .withExif({ IFD0: { Copyright: 'dato-que-no-debe-salir', Artist: 'persona' } })
    .jpeg()
    .toBuffer();
  return new Uint8Array(buffer);
}

describe('ReductorImagenesSharp (FR-018, D-96)', () => {
  const reductor = new ReductorImagenesSharp();

  it('FR-018: genera 480 y 1280 px de ancho en WebP', async () => {
    const original = await jpegConExif(2000, 1000);
    for (const ancho of [480, 1280]) {
      const salida = await reductor.reducir(original, ancho, 70);
      const meta = await sharp(Buffer.from(salida)).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.width).toBe(ancho);
    }
  });

  it('FR-018: mantiene la proporción', async () => {
    const salida = await reductor.reducir(await jpegConExif(2000, 1000), 480, 70);
    const meta = await sharp(Buffer.from(salida)).metadata();
    expect([meta.width, meta.height]).toEqual([480, 240]);
  });

  it('FR-018: no agranda una imagen más chica que el ancho pedido', async () => {
    const salida = await reductor.reducir(await jpegConExif(300, 200), 1280, 70);
    const meta = await sharp(Buffer.from(salida)).metadata();
    expect([meta.width, meta.height]).toEqual([300, 200]);
  });

  it('FR-018, principio I: el resultado no trae EXIF ni otros metadatos', async () => {
    const original = await jpegConExif(800, 600);
    expect((await sharp(Buffer.from(original)).metadata()).exif).toBeDefined();
    const salida = await reductor.reducir(original, 480, 70);
    const meta = await sharp(Buffer.from(salida)).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(Buffer.from(salida).includes(Buffer.from('dato-que-no-debe-salir'))).toBe(false);
  });

  it('D-96: una calidad menor da un archivo más chico', async () => {
    // Ruido determinista (sin Math.random) para que la calidad se note en el tamaño.
    const ancho = 1600;
    const alto = 900;
    const ruido = Buffer.alloc(ancho * alto * 3);
    let semilla = 12345;
    for (let i = 0; i < ruido.length; i++) {
      semilla = (semilla * 1103515245 + 12345) & 0x7fffffff;
      ruido[i] = semilla >> 16;
    }
    const original = new Uint8Array(
      await sharp(ruido, { raw: { width: ancho, height: alto, channels: 3 } })
        .jpeg()
        .toBuffer(),
    );
    const alta = await reductor.reducir(original, 1280, 95);
    const baja = await reductor.reducir(original, 1280, 40);
    expect(baja.length).toBeLessThan(alta.length);
  });
});

describe('ReductorImagenesFalso', () => {
  it('registra las llamadas y puede fallar a pedido', async () => {
    const falso = new ReductorImagenesFalso();
    const bytes = await falso.reducir(new Uint8Array([1, 2, 3]), 480, 70);
    expect(new TextDecoder().decode(bytes)).toBe('webp:480:70');
    expect(falso.llamadas).toEqual([{ anchoPx: 480, calidad: 70, bytes: 3 }]);
    falso.falla = true;
    await expect(falso.reducir(new Uint8Array(), 480, 70)).rejects.toThrow();
  });
});
