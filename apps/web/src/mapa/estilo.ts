import type {
  ExpressionSpecification,
  GeoJSONSourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';
import { MAPA_PMTILES, ZONA_DEMO } from './zona.js';

type Par = [number, number];
type Datos = Exclude<GeoJSONSourceSpecification['data'], string>;
type Coleccion = Extract<Datos, { type: 'FeatureCollection' }>;
type Rasgo = Coleccion['features'][number];
type Geometria = NonNullable<Rasgo['geometry']>;

const { lng: L, lat: B } = ZONA_DEMO;
/** Posición relativa al centro de la zona, en milésimas de grado. */
const p = (dx: number, dy: number): Par => [L + dx / 1000, B + dy / 1000];

/**
 * Geometría de contexto inventada: un parque, senderos, calles y manzanas genéricas alrededor de la
 * zona de demostración. No representa ningún lugar real y no lleva nombres.
 */
function contextoDemo(): Coleccion {
  const f = (clase: string, geometry: Geometria): Rasgo => ({
    type: 'Feature',
    properties: { clase },
    geometry,
  });
  const linea = (clase: string, ...c: Par[]) => f(clase, { type: 'LineString', coordinates: c });
  const poligono = (clase: string, ...c: Par[]) =>
    f(clase, { type: 'Polygon', coordinates: [[...c, c[0] as Par]] });
  const manzana = (x: number, y: number, w = 6, h = 5) =>
    poligono('manzana', p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h));

  return {
    type: 'FeatureCollection',
    features: [
      poligono('parque', p(-9, -7), p(-2, -9), p(6, -6), p(8, 2), p(1, 8), p(-8, 5), p(-11, -1)),
      // Calles en cuadrícula.
      ...[-12, -4, 4, 12].map((y) => linea('calle', p(-20, y), p(20, y))),
      ...[-14, -6.5, 10, 17].map((x) => linea('calle', p(x, -16), p(x, 16))),
      linea('avenida', p(-20, -15), p(20, 15)),
      // Senderos peatonales dentro del parque.
      linea('sendero', p(-10, -1), p(-3, 0), p(2, -3), p(7, -4)),
      linea('sendero', p(-2, -8), p(-1, -2), p(0, 3), p(1, 7)),
      linea('sendero', p(-6, 4), p(-3, 0), p(2, -3)),
      // Manzanas.
      manzana(-19, -11),
      manzana(-19, 5),
      manzana(-13, 5),
      manzana(11, -11),
      manzana(11, 5),
      manzana(11, -3),
      manzana(-13, -15, 5, 2.5),
      manzana(5, 13, 5, 2.5),
    ],
  };
}

/** Estilo local: teselas del PMTiles propio y geometría inventada; nada de terceros (D-23). */
export function estiloDemo(): StyleSpecification {
  return {
    version: 8,
    sources: {
      demo: {
        type: 'vector',
        url: `pmtiles://${MAPA_PMTILES}`,
      },
      contexto: { type: 'geojson', data: contextoDemo() },
    },
    layers: [
      {
        id: 'fondo',
        type: 'background',
        paint: { 'background-color': '#e7efe8' },
      },
      {
        id: 'tierra',
        type: 'fill',
        source: 'demo',
        'source-layer': 'tierra',
        paint: { 'fill-color': '#c5d7c8' },
      },
      {
        id: 'manzanas',
        type: 'fill',
        source: 'contexto',
        filter: ['==', ['get', 'clase'], 'manzana'],
        paint: { 'fill-color': '#dfe3dc', 'fill-outline-color': '#b9c2b8' },
      },
      {
        id: 'parque',
        type: 'fill',
        source: 'contexto',
        filter: ['==', ['get', 'clase'], 'parque'],
        paint: { 'fill-color': '#a9cba6', 'fill-outline-color': '#7fa77b' },
      },
      {
        id: 'calles',
        type: 'line',
        source: 'contexto',
        filter: ['==', ['get', 'clase'], 'calle'],
        paint: { 'line-color': '#ffffff', 'line-width': 4 },
      },
      {
        id: 'avenida',
        type: 'line',
        source: 'contexto',
        filter: ['==', ['get', 'clase'], 'avenida'],
        paint: { 'line-color': '#f3e6c4', 'line-width': 7 },
      },
      {
        id: 'senderos',
        type: 'line',
        source: 'contexto',
        filter: ['==', ['get', 'clase'], 'sendero'],
        paint: { 'line-color': '#8c7b5a', 'line-width': 2, 'line-dasharray': [2, 2] },
      },
    ],
  };
}

/** Tipo de capa de MapLibre, sin importarlo entero. */
type Capa = StyleSpecification['layers'][number];

export interface OpcionesEstiloReal {
  /** `/mapas/….pmtiles` del mismo origen. */
  readonly pmtilesUrl: string;
  /** Plantilla de glyphs; sin ella no se declaran `glyphs` ni capas de texto. */
  readonly glyphsUrl?: string | undefined;
  /** `© OpenStreetMap contributors` (ODbL), tomado del catálogo de textos. */
  readonly atribucion: string;
}

const FUENTE_REAL = 'osm';
const PILA_REGULAR = ['Noto Sans Regular'];
const PILA_MEDIA = ['Noto Sans Medium'];

const ancho = (a: number, b: number, c: number): ExpressionSpecification => [
  'interpolate',
  ['exponential', 1.6],
  ['zoom'],
  10,
  a,
  15,
  b,
  18,
  c,
];

/**
 * Estilo del mapa real: un extracto de OpenStreetMap en PMTiles con el esquema de teselas de
 * Protomaps v4 (capas `earth`, `landuse`, `water`, `roads`, `buildings`, `places`; propiedades `kind`,
 * `kind_detail` y `name`; ver docs/mapas.md). Sin geometría inventada. Los textos (calles, parques,
 * barrios) solo se declaran si hay `glyphsUrl`.
 */
export function estiloReal({
  pmtilesUrl,
  glyphsUrl,
  atribucion,
}: OpcionesEstiloReal): StyleSpecification {
  const fuente = (capa: string) => ({ source: FUENTE_REAL, 'source-layer': capa });
  const calle = (
    id: string,
    tipos: string[],
    color: string,
    w: [number, number, number],
  ): Capa => ({
    id,
    type: 'line',
    ...fuente('roads'),
    filter: ['in', ['get', 'kind'], ['literal', tipos]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ancho(...w) },
  });

  const capas: Capa[] = [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#eef0e8' } },
    { id: 'tierra', type: 'fill', ...fuente('earth'), paint: { 'fill-color': '#eef0e8' } },
    {
      id: 'verde',
      type: 'fill',
      ...fuente('landuse'),
      filter: [
        'in',
        ['get', 'kind'],
        ['literal', ['park', 'garden', 'playground', 'pitch', 'forest', 'wood', 'nature_reserve']],
      ],
      paint: { 'fill-color': '#cfe3c4' },
    },
    { id: 'agua', type: 'fill', ...fuente('water'), paint: { 'fill-color': '#a8cfe6' } },
    {
      id: 'edificios',
      type: 'fill',
      ...fuente('buildings'),
      minzoom: 14,
      paint: { 'fill-color': '#dcd9d0', 'fill-outline-color': '#c4c0b4' },
    },
    {
      id: 'senderos',
      type: 'line',
      ...fuente('roads'),
      filter: ['in', ['get', 'kind'], ['literal', ['path', 'other']]],
      minzoom: 14,
      paint: { 'line-color': '#9b8a66', 'line-width': 1.5, 'line-dasharray': [2, 2] },
    },
    calle('calles-menores', ['minor_road'], '#ffffff', [1, 6, 14]),
    calle('calles-medianas', ['medium_road'], '#fff4d6', [1.5, 8, 18]),
    calle('calles-mayores', ['major_road'], '#fbe3a6', [2, 10, 22]),
    calle('autopistas', ['highway'], '#f4c56a', [2.5, 12, 26]),
  ];

  if (glyphsUrl !== undefined) {
    capas.push(
      {
        id: 'nombres-calles',
        type: 'symbol',
        ...fuente('roads'),
        minzoom: 14,
        filter: ['all', ['has', 'name'], ['!=', ['get', 'kind'], 'path']],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': PILA_REGULAR,
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 14],
        },
        paint: { 'text-color': '#3a3f4a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      },
      {
        id: 'nombres-verde',
        type: 'symbol',
        ...fuente('landuse'),
        minzoom: 14,
        filter: ['all', ['has', 'name'], ['in', ['get', 'kind'], ['literal', ['park', 'garden']]]],
        layout: { 'text-field': ['get', 'name'], 'text-font': PILA_REGULAR, 'text-size': 12 },
        paint: { 'text-color': '#3b6a3a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      },
      {
        id: 'nombres-lugares',
        type: 'symbol',
        ...fuente('places'),
        filter: ['has', 'name'],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': PILA_MEDIA,
          'text-size': ['interpolate', ['linear'], ['zoom'], 10, 12, 16, 16],
        },
        paint: { 'text-color': '#1f2430', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
      },
    );
  }

  return {
    version: 8,
    ...(glyphsUrl === undefined ? {} : { glyphs: glyphsUrl }),
    sources: {
      [FUENTE_REAL]: { type: 'vector', url: `pmtiles://${pmtilesUrl}`, attribution: atribucion },
    },
    layers: capas,
  };
}

/**
 * Tokens de color de las capas GeoJSON superpuestas (011 D-165, CHK012; contrato compartido con
 * 016-A D-213). Equivale a `--real`, `--marino` y `--noche` de `tokens.css`; contraste ≥ 3:1
 * (WCAG 1.4.11) sobre `tierra` real y de demostración.
 */
export const COLOR_AREA_OBRA = '#123a7a';
export const OPACIDAD_AREA_OBRA = 0.16;
export const COLOR_BORDE_AREA_OBRA = '#0b2a5b';

export const COLOR_RADIO_PUNTO = '#123a7a';
export const OPACIDAD_RADIO_PUNTO = 0.14;
export const COLOR_BORDE_RADIO_PUNTO = '#0b2a5b';

export const COLOR_RUMBO_MINIMAPA = '#0b1f45';

/** Relleno y borde del polígono de una obra (`minimapa-area` en 011; compartido con 016-A). */
export function capasAreaObra(fuente: string, prefijo = 'minimapa-area'): [Capa, Capa] {
  return [
    {
      id: prefijo,
      type: 'fill',
      source: fuente,
      paint: { 'fill-color': COLOR_AREA_OBRA, 'fill-opacity': OPACIDAD_AREA_OBRA },
    },
    {
      id: `${prefijo}-borde`,
      type: 'line',
      source: fuente,
      paint: { 'line-color': COLOR_BORDE_AREA_OBRA, 'line-width': 2 },
    },
  ];
}

/** Círculo del radio de validación alrededor del punto fijo (`minimapa-radio`, FR-007). */
export function capasRadioPunto(fuente = 'minimapa-radio'): [Capa, Capa] {
  return [
    {
      id: 'minimapa-radio',
      type: 'fill',
      source: fuente,
      paint: { 'fill-color': COLOR_RADIO_PUNTO, 'fill-opacity': OPACIDAD_RADIO_PUNTO },
    },
    {
      id: 'minimapa-radio-borde',
      type: 'line',
      source: fuente,
      paint: {
        'line-color': COLOR_BORDE_RADIO_PUNTO,
        'line-width': 2,
        'line-dasharray': [3, 2],
      },
    },
  ];
}

/** Línea de rumbo desde la ubicación de la vecina (`minimapa-rumbo`, FR-014). */
export function capaRumboMinimapa(fuente = 'minimapa-rumbo'): Capa {
  return {
    id: 'minimapa-rumbo',
    type: 'line',
    source: fuente,
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': COLOR_RUMBO_MINIMAPA, 'line-width': 3 },
  };
}
