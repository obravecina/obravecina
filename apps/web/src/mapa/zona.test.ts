import { describe, expect, it } from 'vitest';
import { leerConfigMapa, rutaMismoOrigen } from './zona.js';

const GLYPHS = '/mapas/fuentes/{fontstack}/{range}.pbf';

// 011: la configuración del mapa real es opcional y solo acepta rutas del mismo origen.
describe('leerConfigMapa', () => {
  it('sin variables: mapa de demostración', () => {
    expect(leerConfigMapa({})).toEqual({ modo: 'demo' });
  });

  it('con PMTiles, glyphs y centro válidos: modo real', () => {
    expect(
      leerConfigMapa({
        VITE_MAPA_PMTILES_URL: '/mapas/zona.pmtiles',
        VITE_MAPA_GLYPHS_URL: GLYPHS,
        VITE_MAPA_CENTRO: '-70.5, -10.25, 14',
      }),
    ).toEqual({
      modo: 'real',
      pmtilesUrl: '/mapas/zona.pmtiles',
      glyphsUrl: GLYPHS,
      centro: { lng: -70.5, lat: -10.25, zoom: 14 },
    });
  });

  it('rechaza orígenes externos y vuelve a demostración', () => {
    for (const malo of [
      'https://ejemplo.org/zona.pmtiles',
      'http://ejemplo.org/zona.pmtiles',
      '//ejemplo.org/zona.pmtiles',
      'zona.pmtiles',
      '/\\ejemplo.org/zona.pmtiles',
      '/https://ejemplo.org/z.pmtiles',
      '',
    ])
      expect(leerConfigMapa({ VITE_MAPA_PMTILES_URL: malo }), malo).toEqual({ modo: 'demo' });
  });

  it('los glyphs inválidos o sin plantilla se ignoran: el mapa real no declara textos', () => {
    for (const glyphs of [
      'https://ejemplo.org/{fontstack}/{range}.pbf',
      '/mapas/fuentes',
      undefined,
    ])
      expect(
        leerConfigMapa({
          VITE_MAPA_PMTILES_URL: '/mapas/zona.pmtiles',
          VITE_MAPA_GLYPHS_URL: glyphs,
        }),
      ).toEqual({ modo: 'real', pmtilesUrl: '/mapas/zona.pmtiles' });
  });

  it('un centro mal escrito se ignora', () => {
    for (const centro of ['1,2', 'a,b,c', '-200,0,5', '0,95,5', '0,0,40'])
      expect(
        leerConfigMapa({ VITE_MAPA_PMTILES_URL: '/mapas/zona.pmtiles', VITE_MAPA_CENTRO: centro }),
      ).toEqual({ modo: 'real', pmtilesUrl: '/mapas/zona.pmtiles' });
  });

  it('rutaMismoOrigen acepta solo rutas absolutas del sitio', () => {
    expect(rutaMismoOrigen('/mapas/a.pmtiles')).toBe('/mapas/a.pmtiles');
    expect(rutaMismoOrigen(undefined)).toBeUndefined();
  });
});
