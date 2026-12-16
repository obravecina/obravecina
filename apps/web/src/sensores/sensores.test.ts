import { describe, expect, it } from 'vitest';
import { inclinacionDe, rumboDe } from './sensores.js';

describe('FR-006 FR-008: lectura de la orientación', () => {
  it('el rumbo sale de alpha absoluto o de la brújula de iOS', () => {
    expect(rumboDe({ alpha: 270, absolute: true })).toBe(90);
    expect(rumboDe({ alpha: 0, absolute: true })).toBe(0);
    expect(rumboDe({ alpha: 10, absolute: false, webkitCompassHeading: 45 })).toBe(45);
  });

  it('sin brújula no hay rumbo (alpha relativo no sirve)', () => {
    expect(rumboDe({ alpha: 10, absolute: false })).toBeUndefined();
    expect(rumboDe({ alpha: null, absolute: true })).toBeUndefined();
  });

  it('la inclinación es 0 con el teléfono vertical y positiva hacia arriba', () => {
    expect(inclinacionDe({ beta: 90 })).toBe(0);
    expect(inclinacionDe({ beta: 100 })).toBe(10);
    expect(inclinacionDe({ beta: null })).toBeUndefined();
  });
});
