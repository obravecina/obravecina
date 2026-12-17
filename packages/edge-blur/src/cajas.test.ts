import { parametro } from '@obravecina/domain';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { aCoordenadasOriginales, aplicarMargen, nms } from './cajas.js';
import type { Caja, Rect } from './puertos.js';

/** Valores por defecto del catálogo (principio XIII); las pruebas no usan literales de comportamiento. */
function numeroDefecto(clave: string): number {
  const p = parametro(clave);
  if (p.tipo === 'texto') throw new Error(`El parámetro ${clave} no es numérico`);
  return p.defecto;
}

const MARGEN_PCT = numeroDefecto('difuminado.margen_pct');
const UMBRAL_IOU_NMS = 0.4;

function caja(x: number, y: number, ancho: number, alto: number, extras: Partial<Caja> = {}): Caja {
  return { x, y, ancho, alto, confianza: extras.confianza ?? 0.9, tipo: extras.tipo ?? 'cara' };
}

function recorteEsperado(zona: Rect, anchoImagen: number, altoImagen: number): Rect {
  const margenX = zona.ancho * (MARGEN_PCT / 100);
  const margenY = zona.alto * (MARGEN_PCT / 100);
  const x1 = Math.max(0, zona.x - margenX);
  const y1 = Math.max(0, zona.y - margenY);
  const x2 = Math.min(anchoImagen, zona.x + zona.ancho + margenX);
  const y2 = Math.min(altoImagen, zona.y + zona.alto + margenY);
  return { x: x1, y: y1, ancho: Math.max(0, x2 - x1), alto: Math.max(0, y2 - y1) };
}

describe('cajas (FR-002)', () => {
  it('FR-002: el margen agrega difuminado.margen_pct por lado y se recorta a la imagen', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 40, max: 400 }),
        fc.integer({ min: 40, max: 400 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 4, max: 80 }),
        fc.integer({ min: 4, max: 80 }),
        (anchoImagen, altoImagen, x, y, ancho, alto) => {
          const x0 = x % Math.max(1, anchoImagen - 4);
          const y0 = y % Math.max(1, altoImagen - 4);
          const zona: Rect = {
            x: x0,
            y: y0,
            ancho: Math.min(ancho, anchoImagen - x0),
            alto: Math.min(alto, altoImagen - y0),
          };
          const cubierto = aplicarMargen(zona, MARGEN_PCT, anchoImagen, altoImagen);
          const esperado = recorteEsperado(zona, anchoImagen, altoImagen);
          expect(cubierto.x).toBeCloseTo(esperado.x, 6);
          expect(cubierto.y).toBeCloseTo(esperado.y, 6);
          expect(cubierto.ancho).toBeCloseTo(esperado.ancho, 6);
          expect(cubierto.alto).toBeCloseTo(esperado.alto, 6);
          expect(cubierto.x).toBeGreaterThanOrEqual(0);
          expect(cubierto.y).toBeGreaterThanOrEqual(0);
          expect(cubierto.x + cubierto.ancho).toBeLessThanOrEqual(anchoImagen + 1e-9);
          expect(cubierto.y + cubierto.alto).toBeLessThanOrEqual(altoImagen + 1e-9);
          expect(cubierto.ancho).toBeGreaterThanOrEqual(zona.ancho);
          expect(cubierto.alto).toBeGreaterThanOrEqual(zona.alto);
        },
      ),
      { numRuns: 80 },
    );
  });

  it('FR-002: la unión NMS con IoU de 0,4 nunca pierde una caja aislada', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            x: fc.integer({ min: 0, max: 300 }),
            y: fc.integer({ min: 0, max: 300 }),
            ancho: fc.integer({ min: 8, max: 40 }),
            alto: fc.integer({ min: 8, max: 40 }),
            confianza: fc.double({ min: 0.4, max: 0.99, noNaN: true }),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        (muestras) => {
          const aisladas: Caja[] = muestras.map((m, i) =>
            caja((i % 6) * 80, Math.floor(i / 6) * 80, m.ancho, m.alto, {
              confianza: m.confianza,
            }),
          );
          const unidas = nms(aisladas, UMBRAL_IOU_NMS);
          expect(unidas).toHaveLength(aisladas.length);
          for (const original of aisladas) {
            expect(
              unidas.some(
                (u) =>
                  u.x === original.x &&
                  u.y === original.y &&
                  u.ancho === original.ancho &&
                  u.alto === original.alto,
              ),
            ).toBe(true);
          }
        },
      ),
      { numRuns: 40 },
    );
  });

  it('FR-002: las coordenadas de mosaico vuelven bien a la foto original', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2000 }),
        fc.integer({ min: 0, max: 2000 }),
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 0, max: 600 }),
        fc.integer({ min: 4, max: 80 }),
        fc.integer({ min: 4, max: 80 }),
        (origenX, origenY, localX, localY, ancho, alto) => {
          const local = caja(localX, localY, ancho, alto);
          const original = aCoordenadasOriginales(local, origenX, origenY);
          expect(original.x).toBe(localX + origenX);
          expect(original.y).toBe(localY + origenY);
          expect(original.ancho).toBe(ancho);
          expect(original.alto).toBe(alto);
          expect(original.x - origenX).toBe(local.x);
          expect(original.y - origenY).toBe(local.y);
        },
      ),
      { numRuns: 60 },
    );
  });
});
