import { describe, expect, it } from 'vitest';
import { estiloDemo, estiloReal } from './estilo.js';

const ATRIBUCION = '© OpenStreetMap contributors';
const GLYPHS = '/mapas/fuentes/{fontstack}/{range}.pbf';
const real = (glyphsUrl?: string) =>
  estiloReal({ pmtilesUrl: '/mapas/zona.pmtiles', glyphsUrl, atribucion: ATRIBUCION });

describe('estilos del mapa', () => {
  it('la demostración conserva el PMTiles local y la geometría inventada', () => {
    const estilo = estiloDemo();
    expect(Object.keys(estilo.sources)).toEqual(['demo', 'contexto']);
    expect(estilo.sources.demo).toMatchObject({ url: 'pmtiles:///mapas/demostracion.pmtiles' });
    expect(estilo.layers.map((c) => c.id)).toEqual(
      expect.arrayContaining(['manzanas', 'parque', 'calles']),
    );
    expect(estilo.glyphs).toBeUndefined();
  });

  it('el mapa real usa solo el PMTiles configurado: sin capas GeoJSON ficticias', () => {
    const estilo = real(GLYPHS);
    expect(Object.keys(estilo.sources)).toEqual(['osm']);
    expect(estilo.sources.osm).toMatchObject({
      type: 'vector',
      url: 'pmtiles:///mapas/zona.pmtiles',
      attribution: ATRIBUCION,
    });
    for (const capa of estilo.layers) {
      if ('source' in capa) expect(capa.source).toBe('osm');
    }
    expect(estilo.layers.map((c) => c.id)).not.toContain('manzanas');
    expect(estilo.layers.map((c) => c.id)).not.toContain('parque');
  });

  it('con glyphs declara las capas de texto y la plantilla local', () => {
    const estilo = real(GLYPHS);
    expect(estilo.glyphs).toBe(GLYPHS);
    const textos = estilo.layers.filter((c) => c.type === 'symbol');
    expect(textos.length).toBeGreaterThan(0);
    for (const capa of textos) expect(capa.layout?.['text-font']).toBeDefined();
  });

  it('sin glyphs no declara `glyphs` ni ninguna capa de texto', () => {
    const estilo = real();
    expect(estilo.glyphs).toBeUndefined();
    expect(estilo.layers.some((c) => c.type === 'symbol')).toBe(false);
  });

  it('ninguna fuente ni plantilla apunta a otro origen', () => {
    expect(JSON.stringify(real(GLYPHS))).not.toMatch(/https?:\/\//);
  });
});
