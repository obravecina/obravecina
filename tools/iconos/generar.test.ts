/** FR-007 (010): tamaños y formato de los iconos derivados de la marca. */
import { existsSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { leerIco, PUBLICO } from './generar.js';

const leer = (nombre: string) => readFileSync(`${PUBLICO}/${nombre}`);

async function pixel(png: Buffer, x: number, y: number) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return { w: info.width, h: info.height, alfa: info.channels === 4 ? (data[i + 3] ?? 0) : 255 };
}

describe('iconos (FR-007)', () => {
  it('FR-007: icono-192.png mide 192×192', async () => {
    expect(await sharp(leer('icono-192.png')).metadata()).toMatchObject({
      width: 192,
      height: 192,
    });
  });

  it('FR-007: el maskable de 512 es a sangre (las cuatro esquinas son opacas)', async () => {
    const png = leer('icono-maskable-512.png');
    for (const [x, y] of [
      [0, 0],
      [511, 0],
      [0, 511],
      [511, 511],
    ] as const) {
      expect(await pixel(png, x, y)).toEqual({ w: 512, h: 512, alfa: 255 });
    }
  });

  it('FR-007: apple-touch-icon.png mide 180×180 y es opaco', async () => {
    const png = leer('apple-touch-icon.png');
    const meta = await sharp(png).metadata();
    expect(meta).toMatchObject({ width: 180, height: 180 });
    expect(meta.hasAlpha).toBe(false);
  });

  it('FR-007: icono-512.png del kit existe y mide 512×512', async () => {
    expect(await sharp(leer('icono-512.png')).metadata()).toMatchObject({
      width: 512,
      height: 512,
    });
  });

  it('FR-007: favicon.ico tiene cabecera ICO válida y entradas de 16 y 32 px', async () => {
    const ico = leer('favicon.ico');
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2)]).toEqual([0, 1]);
    const entradas = leerIco(ico);
    expect(entradas.map((e) => e.lado)).toEqual([16, 32]);
    for (const { lado, png } of entradas) {
      expect(await sharp(png).metadata()).toMatchObject({
        format: 'png',
        width: lado,
        height: lado,
      });
    }
  });

  it('FR-007: los SVG del kit no llevan texto (ObraVecina va como texto vivo)', () => {
    for (const nombre of ['icono.svg', 'icono-fondo-oscuro.svg']) {
      expect(existsSync(`${PUBLICO}/${nombre}`)).toBe(true);
      expect(readFileSync(`${PUBLICO}/${nombre}`, 'utf8')).not.toMatch(/<text|<tspan|font-family/);
    }
  });
});
