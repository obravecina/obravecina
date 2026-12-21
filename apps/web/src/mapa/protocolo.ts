import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles, Protocol } from 'pmtiles';
import type { CentroMapa } from './zona.js';

let protocolo: Protocol | undefined;

/** Un solo `Protocol` para toda la app: registra `pmtiles://` en MapLibre una sola vez. */
export function protocoloPmtiles(): Protocol {
  if (protocolo) return protocolo;
  // Vite no resuelve el worker de MapLibre solo; sin esta URL el mapa no dibuja.
  maplibregl.setWorkerUrl(workerUrl);
  protocolo = new Protocol();
  maplibregl.addProtocol('pmtiles', protocolo.tile);
  return protocolo;
}

/** Centro y zoom que trae el propio archivo (`pmtiles extract` los calcula); `undefined` si falla. */
export async function centroDelArchivo(url: string): Promise<CentroMapa | undefined> {
  try {
    const archivo = protocoloPmtiles().get(url) ?? new PMTiles(url);
    const h = await archivo.getHeader();
    if (!Number.isFinite(h.centerLon) || !Number.isFinite(h.centerLat)) return undefined;
    return { lng: h.centerLon, lat: h.centerLat, zoom: h.centerZoom || 13 };
  } catch {
    return undefined;
  }
}
