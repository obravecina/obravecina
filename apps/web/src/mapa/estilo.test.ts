import { describe, expect, it } from 'vitest';
import {
  capasAreaObra,
  capasRadioPunto,
  COLOR_BORDE_AREA_OBRA,
  COLOR_BORDE_RADIO_PUNTO,
  estiloDemo,
  estiloReal,
} from './estilo.js';

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

function razon(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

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

  it('FR-007 CHK012: los bordes de minimapa-radio y minimapa-area cumplen contraste ≥ 3:1 sobre el mapa', () => {
    const fondos = ['#eef0e8', '#c5d7c8', '#a9cba6', '#a8cfe6'];
    for (const fondo of fondos) {
      expect(razon(COLOR_BORDE_RADIO_PUNTO, fondo)).toBeGreaterThanOrEqual(3);
      expect(razon(COLOR_BORDE_AREA_OBRA, fondo)).toBeGreaterThanOrEqual(3);
    }
    expect(capasRadioPunto().map((c) => c.id)).toEqual(['minimapa-radio', 'minimapa-radio-borde']);
    expect(capasAreaObra('minimapa-area').map((c) => c.id)).toEqual([
      'minimapa-area',
      'minimapa-area-borde',
    ]);
  });
});

it('FR-006 SC-004 contraste del borde sobre tierra real y demo', () => {
  for (const estilo of [real(), estiloDemo()]) {
    const tierra = estilo.layers.find((c) => c.id === 'tierra');
    const fondo = tierra?.type === 'fill' ? tierra.paint?.['fill-color'] : undefined;
    expect(typeof fondo).toBe('string');
    expect(razon(COLOR_BORDE_AREA_OBRA, String(fondo))).toBeGreaterThanOrEqual(3);
  }
});
