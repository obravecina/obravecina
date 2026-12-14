import { describe, expect, it } from 'vitest';
import { claveOpinionSemanal, puedePublicarResultado, semanaIso } from './opiniones.js';

describe('puedePublicarResultado (principio V)', () => {
  it('no publica con menos de 10 opiniones', () => {
    expect(puedePublicarResultado(0)).toBe(false);
    expect(puedePublicarResultado(9)).toBe(false);
  });

  it('publica con 10 o más opiniones', () => {
    expect(puedePublicarResultado(10)).toBe(true);
    expect(puedePublicarResultado(250)).toBe(true);
  });

  it('rechaza valores no enteros', () => {
    expect(puedePublicarResultado(10.5)).toBe(false);
    expect(puedePublicarResultado(Number.NaN)).toBe(false);
  });
});

describe('claveOpinionSemanal (principio V)', () => {
  it('es igual para la misma persona, punto y semana', () => {
    const lunes = new Date('2026-12-14T08:00:00Z');
    const domingo = new Date('2026-12-20T20:00:00Z');
    expect(claveOpinionSemanal('h1', 'p1', lunes)).toBe(claveOpinionSemanal('h1', 'p1', domingo));
  });

  it('cambia con la semana, el punto o la persona', () => {
    const fecha = new Date('2026-12-14T08:00:00Z');
    const base = claveOpinionSemanal('h1', 'p1', fecha);
    expect(claveOpinionSemanal('h1', 'p1', new Date('2026-12-21T08:00:00Z'))).not.toBe(base);
    expect(claveOpinionSemanal('h1', 'p2', fecha)).not.toBe(base);
    expect(claveOpinionSemanal('h2', 'p1', fecha)).not.toBe(base);
  });

  it('calcula la semana ISO en el cambio de año', () => {
    expect(semanaIso(new Date('2026-12-31T12:00:00Z'))).toBe('2026-W53');
    expect(semanaIso(new Date('2027-01-04T12:00:00Z'))).toBe('2027-W01');
  });
});
