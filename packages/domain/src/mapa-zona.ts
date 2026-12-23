import { desplazar, type AreaGeoJson, type Coordenada } from './geo.js';
import { puntoEnBbox } from './mapa.js';

export type BboxZona = readonly [oeste: number, sur: number, este: number, norte: number];
/** Margen de presentación de la propuesta editable, en metros (D-202). */
export const MARGEN_BBOX_SUGERIDO_M = 1000;

export function validarRutaMapa(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\/mapas\/[a-z0-9][a-z0-9-]{0,62}\.pmtiles$/.test(valor);
}

export function validarBytesMapa(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor > 0;
}

export function validarBbox(valor: unknown): valor is BboxZona {
  if (!Array.isArray(valor) || valor.length !== 4 || !valor.every(Number.isFinite)) return false;
  const [o, s, e, n] = valor as number[];
  return (
    o !== undefined &&
    s !== undefined &&
    e !== undefined &&
    n !== undefined &&
    o >= -180 &&
    e <= 180 &&
    s >= -90 &&
    n <= 90 &&
    o < e &&
    s < n
  );
}

// Las áreas históricas son JSON. Solo usamos los anillos exteriores de geometrías reconocidas.
function esArea(valor: unknown): valor is AreaGeoJson {
  if (!valor || typeof valor !== 'object' || !('type' in valor) || !('coordinates' in valor))
    return false;
  const poligonos: unknown =
    valor.type === 'Polygon'
      ? [valor.coordinates]
      : valor.type === 'MultiPolygon'
        ? valor.coordinates
        : null;
  return (
    Array.isArray(poligonos) &&
    poligonos.every(
      (p) =>
        Array.isArray(p) &&
        p.every(
          (a) =>
            Array.isArray(a) &&
            a.every(
              (c) =>
                Array.isArray(c) &&
                Number.isFinite(c[0]) &&
                Number.isFinite(c[1]) &&
                Math.abs(c[0]) <= 180 &&
                Math.abs(c[1]) <= 90,
            ),
        ),
    )
  );
}

export function bboxSugerido(
  areas: readonly unknown[],
  margenM = MARGEN_BBOX_SUGERIDO_M,
): BboxZona | null {
  let oeste = Infinity,
    sur = Infinity,
    este = -Infinity,
    norte = -Infinity;
  for (const area of areas) {
    if (!esArea(area)) continue;
    const poligonos = area.type === 'Polygon' ? [area.coordinates] : area.coordinates;
    for (const poligono of poligonos) {
      for (const [lng, lat] of poligono[0] ?? []) {
        oeste = Math.min(oeste, lng);
        sur = Math.min(sur, lat);
        este = Math.max(este, lng);
        norte = Math.max(norte, lat);
      }
    }
  }
  if (!Number.isFinite(oeste) || este - oeste > 180) return null;
  const lat = Math.max(Math.abs(sur), Math.abs(norte));
  const caja = [
    desplazar({ lat, lng: oeste }, 270, margenM).lng,
    desplazar({ lat: sur, lng: oeste }, 180, margenM).lat,
    desplazar({ lat, lng: este }, 90, margenM).lng,
    desplazar({ lat: norte, lng: este }, 0, margenM).lat,
  ];
  return validarBbox(caja) ? caja : null;
}

/** Con un punto sin mapa propio corresponde el respaldo de la instalación. */
export function elegirZona<T extends { readonly municipalidadId: string; readonly bbox: BboxZona }>(
  zonas: readonly T[],
  { municipalidadId, centro }: { readonly municipalidadId?: string; readonly centro?: Coordenada },
): T | undefined {
  if (municipalidadId !== undefined)
    return zonas.find((z) => z.municipalidadId === municipalidadId);
  if (!centro) return undefined;
  let elegida: T | undefined;
  let menor = Infinity;
  for (const zona of zonas) {
    const [oeste, sur, este, norte] = zona.bbox;
    const superficie = (este - oeste) * (norte - sur);
    if (superficie < menor && puntoEnBbox(centro, { oeste, sur, este, norte })) {
      elegida = zona;
      menor = superficie;
    }
  }
  return elegida;
}
