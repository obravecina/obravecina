import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { cabecerasCachePublica, debeRegenerarAlLeer } from './pagina-publica.js';

/** D-94, D-100, principio XIII: toda cifra de la caché sale de `maxMin`. */
describe('cabecerasCachePublica', () => {
  it('con 5 minutos: 60 s, 240 s y 24 h', () => {
    expect(cabecerasCachePublica(5)).toBe('public, max-age=60, s-maxage=240, stale-if-error=86400');
  });

  it('con 1 y 15 minutos todo es proporcional a maxMin', () => {
    expect(cabecerasCachePublica(1)).toBe('public, max-age=12, s-maxage=48, stale-if-error=17280');
    expect(cabecerasCachePublica(15)).toBe(
      'public, max-age=180, s-maxage=720, stale-if-error=259200',
    );
  });

  it('propiedad: max-age + s-maxage nunca pasa de maxMin·60', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 15 }), (maxMin) => {
        const m = /max-age=(\d+), s-maxage=(\d+), stale-if-error=(\d+)/.exec(
          cabecerasCachePublica(maxMin),
        );
        const [a, b, c] = [Number(m?.[1]), Number(m?.[2]), Number(m?.[3])];
        expect(a).toBe(maxMin * 12);
        expect(b).toBe(maxMin * 48);
        expect(c).toBe(maxMin * 17280);
        expect(a + b).toBeLessThanOrEqual(maxMin * 60);
      }),
    );
  });
});

describe('debeRegenerarAlLeer', () => {
  const desde = new Date('2026-12-19T15:00:00Z');
  const ahora = (min: number) => new Date(desde.getTime() + min * 60_000);

  it('solo si está sucia y tiene más de maxMin minutos', () => {
    const sucia = { sucia: true, suciaDesde: desde };
    expect(debeRegenerarAlLeer(sucia, ahora(4), 5)).toBe(false);
    expect(debeRegenerarAlLeer(sucia, ahora(5), 5)).toBe(false);
    expect(debeRegenerarAlLeer(sucia, ahora(6), 5)).toBe(true);
  });

  it('una instantánea limpia nunca regenera al leer', () => {
    expect(debeRegenerarAlLeer({ sucia: false, suciaDesde: null }, ahora(600), 5)).toBe(false);
  });
});
