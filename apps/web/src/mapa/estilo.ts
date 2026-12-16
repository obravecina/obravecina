import type { StyleSpecification } from 'maplibre-gl';
import { MAPA_PMTILES } from './zona.js';

/** Estilo local: teselas del PMTiles propio, sin fuentes ni teselas de terceros (D-23). */
export function estiloDemo(): StyleSpecification {
  return {
    version: 8,
    sources: {
      demo: {
        type: 'vector',
        url: `pmtiles://${MAPA_PMTILES}`,
      },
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
    ],
  };
}
