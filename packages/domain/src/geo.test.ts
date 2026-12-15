import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { numeroVigente } from './configuracion/index.js';
import { dentroDelRadio, desplazar, diferenciaAngulo, distanciaM, rumbo } from './geo.js';

// Geometría del dominio, sin PostGIS (001/research.md D-06). Los radios salen del catálogo
// (principio XIII): las pruebas usan el valor por defecto de `captura.radio_validacion_m`.
const RADIO_M = numeroVigente('captura.radio_validacion_m');

// Puntos de prueba lejos de los polos y del antimeridiano, donde los redondeos son estables.
const coordenada = fc.record({
  lat: fc.double({ min: -80, max: 80, noNaN: true }),
  lng: fc.double({ min: -170, max: 170, noNaN: true }),
});
const angulo = fc.double({ min: -1080, max: 1080, noNaN: true });
const centro = { lat: -12.0464, lng: -77.0428 };

describe('distanciaM (haversine, D-06)', () => {
  it('es simétrica y no negativa', () => {
    fc.assert(
      fc.property(coordenada, coordenada, (a, b) => {
        const ab = distanciaM(a, b);
        expect(ab).toBeGreaterThanOrEqual(0);
        expect(ab).toBeCloseTo(distanciaM(b, a), 6);
      }),
    );
  });

  it('es cero entre un punto y sí mismo', () => {
    fc.assert(
      fc.property(coordenada, (a) => {
        expect(distanciaM(a, a)).toBe(0);
      }),
    );
  });

  it('cumple la desigualdad triangular', () => {
    fc.assert(
      fc.property(coordenada, coordenada, coordenada, (a, b, c) => {
        expect(distanciaM(a, c)).toBeLessThanOrEqual(distanciaM(a, b) + distanciaM(b, c) + 1e-6);
      }),
    );
  });

  it('una centésima de grado de latitud mide unos 1112 m', () => {
    expect(distanciaM(centro, { lat: centro.lat - 0.01, lng: centro.lng })).toBeCloseTo(1111.95, 1);
  });

  it('desplazar y medir vuelven a dar la misma distancia', () => {
    fc.assert(
      fc.property(
        coordenada,
        fc.double({ min: 0, max: 359.9, noNaN: true }),
        fc.double({ min: 0, max: 5000, noNaN: true }),
        (a, direccion, metros) => {
          expect(distanciaM(a, desplazar(a, direccion, metros))).toBeCloseTo(metros, 3);
        },
      ),
    );
  });
});

describe('dentroDelRadio (FR-003)', () => {
  const cerca = (metros: number) => desplazar(centro, 45, metros);

  it('FR-003: dentro del radio con buena precisión habilita la captura', () => {
    expect(dentroDelRadio({ ...cerca(RADIO_M - 1), precisionM: 5 }, centro, RADIO_M)).toBe(
      'dentro',
    );
  });

  it('FR-003: fuera del radio con buena precisión no la habilita', () => {
    expect(dentroDelRadio({ ...cerca(RADIO_M + 15), precisionM: 5 }, centro, RADIO_M)).toBe(
      'fuera',
    );
  });

  it('FR-003: con precisión peor que el radio, el punto dentro del margen de error queda como impreciso', () => {
    const precision = RADIO_M * 2;
    expect(dentroDelRadio({ ...cerca(RADIO_M + 10), precisionM: precision }, centro, RADIO_M)).toBe(
      'impreciso',
    );
    expect(dentroDelRadio({ ...cerca(1), precisionM: precision }, centro, RADIO_M)).toBe(
      'impreciso',
    );
  });

  it('FR-003: con precisión peor que el radio, fuera incluso con el margen de error no la habilita', () => {
    const precision = RADIO_M * 2;
    expect(
      dentroDelRadio({ ...cerca(precision + 1), precisionM: precision }, centro, RADIO_M),
    ).toBe('fuera');
  });

  it('FR-003: valores inválidos nunca habilitan la captura', () => {
    const mal = [
      { lat: Number.NaN, lng: 0, precisionM: 5 },
      { lat: 91, lng: 0, precisionM: 5 },
      { lat: 0, lng: 181, precisionM: 5 },
      { ...centro, precisionM: -1 },
      { ...centro, precisionM: Number.POSITIVE_INFINITY },
    ];
    for (const posicion of mal) expect(dentroDelRadio(posicion, centro, RADIO_M)).toBe('fuera');
    expect(dentroDelRadio({ ...centro, precisionM: 5 }, centro, 0)).toBe('fuera');
  });

  it('FR-003: una posición más cercana nunca da un resultado peor', () => {
    const orden = { dentro: 0, impreciso: 1, fuera: 2 } as const;
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 200, noNaN: true }),
        fc.double({ min: 0, max: 200, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        (d1, d2, precisionM) => {
          const [cercana, lejana] = d1 <= d2 ? [d1, d2] : [d2, d1];
          const r1 = dentroDelRadio({ ...cerca(cercana), precisionM }, centro, RADIO_M);
          const r2 = dentroDelRadio({ ...cerca(lejana), precisionM }, centro, RADIO_M);
          expect(orden[r1]).toBeLessThanOrEqual(orden[r2]);
        },
      ),
    );
  });
});

describe('rumbo y diferenciaAngulo (FR-007)', () => {
  it('el rumbo está en [0, 360)', () => {
    fc.assert(
      fc.property(coordenada, coordenada, (a, b) => {
        const r = rumbo(a, b);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThan(360);
      }),
    );
  });

  it('norte, este, sur y oeste dan 0, 90, 180 y 270', () => {
    expect(rumbo(centro, { lat: centro.lat + 0.01, lng: centro.lng })).toBeCloseTo(0, 6);
    expect(rumbo(centro, { lat: centro.lat, lng: centro.lng + 0.01 })).toBeCloseTo(90, 1);
    expect(rumbo(centro, { lat: centro.lat - 0.01, lng: centro.lng })).toBeCloseTo(180, 6);
    expect(rumbo(centro, { lat: centro.lat, lng: centro.lng - 0.01 })).toBeCloseTo(270, 1);
  });

  it('el rumbo de desplazar es la dirección pedida', () => {
    fc.assert(
      fc.property(coordenada, fc.double({ min: 0, max: 359, noNaN: true }), (a, direccion) => {
        const b = desplazar(a, direccion, 100);
        expect(diferenciaAngulo(rumbo(a, b), direccion)).toBeLessThan(0.01);
      }),
    );
  });

  it('la diferencia de ángulos está en [0, 180], es simétrica e ignora las vueltas completas', () => {
    fc.assert(
      fc.property(angulo, angulo, fc.integer({ min: -3, max: 3 }), (a, b, vueltas) => {
        const d = diferenciaAngulo(a, b);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(180);
        expect(d).toBeCloseTo(diferenciaAngulo(b, a), 9);
        expect(diferenciaAngulo(a + 360 * vueltas, b)).toBeCloseTo(d, 6);
      }),
    );
  });

  it('la diferencia cruza el norte por el camino corto', () => {
    expect(diferenciaAngulo(350, 10)).toBeCloseTo(20, 9);
    expect(diferenciaAngulo(0, 180)).toBeCloseTo(180, 9);
  });
});
