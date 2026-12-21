import type { GeoJSONSourceSpecification, StyleSpecification } from 'maplibre-gl';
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
