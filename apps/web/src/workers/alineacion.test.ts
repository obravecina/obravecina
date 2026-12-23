import { UMBRAL_COINCIDENCIA } from '@obravecina/domain';
import { describe, expect, it } from 'vitest';
import { bordes, coincidencia, evaluar } from './alineacion.worker.js';

const ANCHO = 160;
const ALTO = 120;

/** Un cuadro negro con un rectángulo blanco, corrido `dx` píxeles a la derecha. */
function cuadro(dx: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(ANCHO * ALTO * 4);
  for (let y = 0; y < ALTO; y++) {
    for (let x = 0; x < ANCHO; x++) {
      const blanco = x >= 40 + dx && x < 100 + dx && y >= 30 && y < 90;
      const i = (y * ANCHO + x) * 4;
      rgba.fill(blanco ? 255 : 0, i, i + 3);
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

describe('FR-007: Worker de alineación', () => {
  const silueta = bordes(cuadro(0), ANCHO, ALTO);

  it('con un cuadro igual a la silueta la coincidencia supera el umbral', () => {
    const c = coincidencia(bordes(cuadro(0), ANCHO, ALTO), silueta, ANCHO, ALTO);
    expect(c).toBeGreaterThan(UMBRAL_COINCIDENCIA);
  });

  it('con un cuadro desplazado no lo supera', () => {
    const c = coincidencia(bordes(cuadro(40), ANCHO, ALTO), silueta, ANCHO, ALTO);
    expect(c).toBeLessThan(UMBRAL_COINCIDENCIA);
  });

  it('sin bordes en la silueta no hay coincidencia', () => {
    const vacia = new Uint8Array(ANCHO * ALTO);
    expect(coincidencia(bordes(cuadro(0), ANCHO, ALTO), vacia, ANCHO, ALTO)).toBe(0);
  });
});

it('FR-006 FR-007: corrige un desplazamiento medido y omite pistas sin bordes', () => {
  const ref = bordes(cuadro(0), ANCHO, ALTO);
  expect(evaluar(bordes(cuadro(6), ANCHO, ALTO), ref, ANCHO, ALTO).ajuste).toBe('derecha');
  expect(evaluar(ref, new Uint8Array(ref.length), ANCHO, ALTO).ajuste).toBeUndefined();
});
