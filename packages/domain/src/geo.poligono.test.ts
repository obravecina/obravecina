import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  desplazar,
  dentroDelArea,
  distanciaAlBordeM,
  distanciaM,
  type AreaGeoJson,
  type Coordenada,
} from './geo.js';

// Obra de demostración: cuadrado de 400 m de lado centrado en un punto sintético.
const centro: Coordenada = { lat: -12.05, lng: -77.05 };
function cuadrado(centroC: Coordenada, ladoM: number): readonly [number, number][] {
  const m = ladoM / 2;
  const norte = desplazar(centroC, 0, m).lat;
  const sur = desplazar(centroC, 180, m).lat;
  const este = desplazar(centroC, 90, m).lng;
  const oeste = desplazar(centroC, 270, m).lng;
  return [
    [oeste, sur],
    [este, sur],
    [este, norte],
    [oeste, norte],
    [oeste, sur],
  ];
}
const area: AreaGeoJson = { type: 'Polygon', coordinates: [cuadrado(centro, 400)] };

describe('área poligonal de la obra (D-60)', () => {
  it('FR-003: el centro está dentro y un punto lejano, fuera', () => {
    expect(dentroDelArea(centro, area)).toBe(true);
    expect(dentroDelArea(desplazar(centro, 90, 1000), area)).toBe(false);
  });

  it('FR-003: los huecos del polígono cuentan como fuera', () => {
    const conHueco: AreaGeoJson = {
      type: 'Polygon',
      coordinates: [cuadrado(centro, 400), cuadrado(centro, 100)],
    };
    expect(dentroDelArea(centro, conHueco)).toBe(false);
    expect(dentroDelArea(desplazar(centro, 90, 150), conHueco)).toBe(true);
  });

  it('FR-003: MultiPolygon acepta cualquiera de sus partes', () => {
    const otro = desplazar(centro, 90, 3000);
    const multi: AreaGeoJson = {
      type: 'MultiPolygon',
      coordinates: [[cuadrado(centro, 400)], [cuadrado(otro, 400)]],
    };
    expect(dentroDelArea(otro, multi)).toBe(true);
    expect(dentroDelArea(desplazar(centro, 90, 1500), multi)).toBe(false);
  });

  it('FR-003: entradas inválidas nunca cuentan como dentro', () => {
    expect(dentroDelArea({ lat: Number.NaN, lng: 0 }, area)).toBe(false);
    expect(dentroDelArea(centro, { type: 'Polygon', coordinates: [] })).toBe(false);
    expect(distanciaAlBordeM(centro, { type: 'Polygon', coordinates: [] })).toBe(
      Number.POSITIVE_INFINITY,
    );
  });

  it('SC-002: a 250 m del borde pasa el máximo de 300 m y a 350 m no', () => {
    const maximo = 300;
    const este250 = desplazar(centro, 90, 200 + 250);
    const este350 = desplazar(centro, 90, 200 + 350);
    expect(dentroDelArea(este250, area)).toBe(false);
    expect(distanciaAlBordeM(este250, area)).toBeGreaterThan(249);
    expect(distanciaAlBordeM(este250, area)).toBeLessThan(251);
    expect(distanciaAlBordeM(este250, area) <= maximo).toBe(true);
    expect(distanciaAlBordeM(este350, area) <= maximo).toBe(false);
  });

  it('FR-003: la precisión del GPS se aplica del lado conservador', () => {
    // A 250 m del borde con 60 m de error, el peor caso está a 310 m: no cumple el máximo.
    const p = desplazar(centro, 90, 200 + 250);
    const precisionM = 60;
    expect(distanciaAlBordeM(p, area) + precisionM <= 300).toBe(false);
    // Y "fuera seguro" exige seguir fuera aun restando la precisión.
    const casiDentro = desplazar(centro, 90, 200 + 30);
    expect(distanciaAlBordeM(casiDentro, area) - precisionM > 0).toBe(false);
  });

  it('FR-003: la distancia al borde coincide con haversine (propiedades)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: 210, max: 900 }),
        (rumbo, m) => {
          const p = desplazar(centro, rumbo, m);
          const d = distanciaAlBordeM(p, area);
          // El borde más cercano nunca está más lejos que el centro menos la mitad del lado.
          expect(d).toBeLessThanOrEqual(distanciaM(p, centro) + 1e-6);
          expect(d).toBeGreaterThanOrEqual(0);
          // Contra haversine: el punto del borde más cercano en un eje.
          if (rumbo === 90) expect(Math.abs(d - (m - 200))).toBeLessThan(1);
        },
      ),
    );
  });

  it('FR-003: dentro del área, la distancia al borde es la del lado más cercano', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -150, max: 150 }),
        fc.integer({ min: -150, max: 150 }),
        (e, n) => {
          const p = desplazar(desplazar(centro, 90, e), 0, n);
          const esperado = 200 - Math.max(Math.abs(e), Math.abs(n));
          expect(dentroDelArea(p, area)).toBe(true);
          expect(Math.abs(distanciaAlBordeM(p, area) - esperado)).toBeLessThan(1);
        },
      ),
    );
  });
});
