import { expect, it } from 'vitest';
import { distanciaM, type AreaGeoJson } from './geo.js';
import {
  validarRutaMapa,
  validarBbox,
  validarBytesMapa,
  bboxSugerido,
  elegirZona,
} from './mapa-zona.js';

it('FR-002 FR-007 SC-003 limita la ruta al archivo local', () => {
  for (const ruta of [
    'https://h/x.pmtiles',
    '//h/x.pmtiles',
    '/mapas/../x.pmtiles',
    '/mapas/A.pmtiles',
    '/otra/x.pmtiles',
    '/mapas/x.pmtiles?v=1',
    '/mapas/x.pmtiles#x',
    '/mapas/x/y.pmtiles',
    '/mapas/-x.pmtiles',
    '/mapas/' + 'a'.repeat(64) + '.pmtiles',
    ['/mapas/a.pmtiles'],
    null,
  ])
    expect(validarRutaMapa(ruta)).toBe(false);
  for (const nombre of ['a', '1-2', 'a'.repeat(63)])
    expect(validarRutaMapa('/mapas/' + nombre + '.pmtiles')).toBe(true);
});
it('FR-002 FR-007 límites ordenados y bytes enteros positivos', () => {
  for (const valor of [
    null,
    [],
    [0, 1, 2],
    [0, 0, 0, 1],
    [0, 1, 1, 0],
    [179, 0, -179, 1],
    [-181, 0, 0, 1],
    [0, -91, 1, 1],
    [0, 0, 181, 1],
    [0, 0, 1, 91],
    [0, 0, 1, NaN],
    [0, 0, 1, '1'],
  ])
    expect(validarBbox(valor)).toBe(false);
  expect(validarBbox([-180, -90, 180, 90])).toBe(true);
  for (const valor of [0, -1, 1.1, '2', Infinity, 2 ** 53])
    expect(validarBytesMapa(valor)).toBe(false);
  expect(validarBytesMapa(1)).toBe(true);
});
it('FR-009 cubre polígonos y multipolígonos con 1000 m de margen', () => {
  const a: AreaGeoJson = {
    type: 'Polygon',
    coordinates: [
      [
        [1, 1],
        [2, 1],
        [1, 2],
        [1, 1],
      ],
    ],
  };
  const b: AreaGeoJson = {
    type: 'MultiPolygon',
    coordinates: [
      a.coordinates,
      [
        [
          [-2, -2],
          [-1, -2],
          [-1, -1],
          [-2, -2],
        ],
      ],
    ],
  };
  expect(bboxSugerido([])).toBeNull();
  expect(bboxSugerido([a])?.[0]).toBeCloseTo(0.991, 3);
  const caja = bboxSugerido([a, b]);
  if (!caja) throw new Error('Faltan límites');
  const [o, s, e, n] = caja;
  expect(distanciaM({ lng: o, lat: -2 }, { lng: -2, lat: -2 })).toBeCloseTo(1000, 1);
  expect(distanciaM({ lng: 2, lat: n }, { lng: 2, lat: 2 })).toBeCloseTo(1000, 1);
  expect(e).toBeGreaterThan(2);
  expect(s).toBeLessThan(-2);
});
it('FR-014 SC-004 prioriza el id y en su ausencia la menor zona del centro', () => {
  const grande = { municipalidadId: 'a', bbox: [0, 0, 4, 4] } as const;
  const chica = { municipalidadId: 'b', bbox: [0, 0, 2, 2] } as const;
  const zonas = [grande, chica];
  const centro = { lng: 1, lat: 1 };
  expect(elegirZona(zonas, { municipalidadId: 'a', centro })).toBe(grande);
  expect(elegirZona(zonas, { centro })).toBe(chica);
  expect(elegirZona(zonas, { municipalidadId: 'c', centro })).toBeUndefined();
  expect(elegirZona(zonas, { centro: { lng: -1, lat: 1 } })).toBeUndefined();
});
