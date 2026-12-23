import { expect, it } from 'vitest';
import { leerZonas } from './zonas.js';
it('FR-014 FR-019 SC-002 descarta rutas inválidas y datos incompletos', () => {
  const zona = {
    municipalidadId: 'a',
    nombre: 'Zona A',
    bbox: [0, 0, 1, 1],
    version: 1,
    bytes: 12,
    pmtilesUrl: '/mapas/a.pmtiles',
  };
  expect(
    leerZonas([
      null,
      {},
      zona,
      ...['//externo/a', '/mapas/../a.pmtiles', '/mapas/a.pmtiles?x'].map((pmtilesUrl) => ({
        ...zona,
        pmtilesUrl,
      })),
    ]),
  ).toEqual([zona]);
});
