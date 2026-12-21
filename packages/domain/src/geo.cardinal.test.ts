import { describe, expect, it } from 'vitest';
import { cardinal, CARDINALES } from './geo.js';

// 011 (mapa): el rumbo se dice con palabras, no con grados crudos como «177°».
describe('cardinal', () => {
  it('cada rumbo de la brújula cae en su punto cardinal', () => {
    const esperado = [
      [0, 'N'],
      [45, 'NE'],
      [90, 'E'],
      [135, 'SE'],
      [177, 'S'],
      [225, 'SW'],
      [270, 'W'],
      [315, 'NW'],
    ] as const;
    for (const [grados, punto] of esperado) expect(cardinal(grados), `${grados}°`).toBe(punto);
  });

  it('los bordes de sector son estables: 22.5° ya es NE y 337.5° vuelve a N', () => {
    expect(cardinal(22.4)).toBe('N');
    expect(cardinal(22.5)).toBe('NE');
    expect(cardinal(337.4)).toBe('NW');
    expect(cardinal(337.5)).toBe('N');
    expect(cardinal(359.9)).toBe('N');
  });

  it('normaliza ángulos fuera de [0, 360) y no se rompe con valores no finitos', () => {
    expect(cardinal(360)).toBe('N');
    expect(cardinal(-90)).toBe('W');
    expect(cardinal(450)).toBe('E');
    expect(cardinal(Number.NaN)).toBe('N');
  });

  it('las claves son neutras: sin «NO» ni «O» en español', () => {
    expect([...CARDINALES]).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
  });
});
