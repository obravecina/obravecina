import { describe, expect, it } from 'vitest';
import { detectarZonas } from './index.js';
import { generarMosaicos, LADO_MOSAICO_PX, TRASLAPE_MOSAICO } from './mosaicos.js';
import type { Caja, Detector, ImagenRGBA, TipoZona } from './puertos.js';

function imagen(ancho: number, alto: number): ImagenRGBA {
  return { ancho, alto, datos: new Uint8ClampedArray(ancho * alto * 4) };
}

function cubrePixel(
  mosaicos: readonly { x: number; y: number; ancho: number; alto: number }[],
  x: number,
  y: number,
): boolean {
  return mosaicos.some((m) => x >= m.x && y >= m.y && x < m.x + m.ancho && y < m.y + m.alto);
}

class DetectorRegistro implements Detector {
  readonly version = 'falso-mosaicos';
  readonly vistas: { ancho: number; alto: number; tipo: TipoZona }[] = [];

  async detectar(imagenVista: ImagenRGBA, tipo: TipoZona): Promise<readonly Caja[]> {
    this.vistas.push({ ancho: imagenVista.ancho, alto: imagenVista.alto, tipo });
    return [];
  }
}

describe('mosaicos (FR-003, FR-017)', () => {
  it('FR-003: los mosaicos de 640 px con 25% de traslape cubren toda la foto', () => {
    const tamanos: ReadonlyArray<readonly [number, number]> = [
      [100, 80],
      [640, 640],
      [641, 480],
      [1920, 1080],
      [4000, 3000],
    ];
    expect(LADO_MOSAICO_PX).toBe(640);
    expect(TRASLAPE_MOSAICO).toBe(0.25);

    for (const [ancho, alto] of tamanos) {
      const mosaicos = generarMosaicos(ancho, alto);
      expect(mosaicos.length).toBeGreaterThan(0);
      for (const m of mosaicos) {
        expect(m.ancho).toBeLessThanOrEqual(Math.min(LADO_MOSAICO_PX, ancho));
        expect(m.alto).toBeLessThanOrEqual(Math.min(LADO_MOSAICO_PX, alto));
        expect(m.x).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.x + m.ancho).toBeLessThanOrEqual(ancho);
        expect(m.y + m.alto).toBeLessThanOrEqual(alto);
      }
      const paso = Math.max(1, Math.floor(LADO_MOSAICO_PX * (1 - TRASLAPE_MOSAICO)));
      if (ancho > LADO_MOSAICO_PX || alto > LADO_MOSAICO_PX) {
        const ox = mosaicos.map((m) => m.x).filter((x, i, xs) => xs.indexOf(x) === i);
        const oy = mosaicos.map((m) => m.y).filter((y, i, ys) => ys.indexOf(y) === i);
        for (let i = 1; i < ox.length; i++) {
          const actual = ox[i];
          const previo = ox[i - 1];
          if (actual === undefined || previo === undefined) throw new Error('origen de mosaico');
          expect(actual - previo).toBeLessThanOrEqual(paso);
        }
        for (let i = 1; i < oy.length; i++) {
          const actual = oy[i];
          const previo = oy[i - 1];
          if (actual === undefined || previo === undefined) throw new Error('origen de mosaico');
          expect(actual - previo).toBeLessThanOrEqual(paso);
        }
      }
      for (let y = 0; y < alto; y += Math.max(1, Math.floor(alto / 17))) {
        for (let x = 0; x < ancho; x += Math.max(1, Math.floor(ancho / 19))) {
          expect(cubrePixel(mosaicos, x, y)).toBe(true);
        }
      }
      expect(cubrePixel(mosaicos, 0, 0)).toBe(true);
      expect(cubrePixel(mosaicos, ancho - 1, alto - 1)).toBe(true);
    }
  });

  it('FR-017: la detección corre sobre la resolución original antes de reducir', async () => {
    const ancho = 4000;
    const alto = 240;
    const foto = imagen(ancho, alto);
    const detector = new DetectorRegistro();
    await detectarZonas(foto, detector);
    expect(detector.vistas.length).toBeGreaterThan(0);
    expect(detector.vistas.some((v) => v.ancho === ancho && v.alto === alto)).toBe(true);
    expect(detector.vistas.some((v) => v.tipo === 'cara')).toBe(true);
    expect(detector.vistas.some((v) => v.tipo === 'placa')).toBe(true);
  });
});
