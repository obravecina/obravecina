/**
 * Geometría del dominio, sin PostGIS (001/research.md D-06): distancia (haversine), radio de
 * validación con margen por precisión (FR-003), rumbo entre dos puntos y diferencia de ángulos
 * (FR-007). Sin dependencias: corre igual en el teléfono, en el servidor y en cualquier nube.
 */

export interface Coordenada {
  readonly lat: number;
  readonly lng: number;
}

/** Lo que manda el teléfono una sola vez y el servidor descarta al responder (D-22, FR-004). */
export interface PosicionMedida extends Coordenada {
  /** Radio de error que informa el GPS, en metros. */
  readonly precisionM: number;
}

/**
 * - `dentro`: el vecino está dentro del radio y el GPS es preciso.
 * - `impreciso`: el GPS es peor que el radio, pero el punto queda dentro de su margen de error;
 *   se permite capturar con la marca "ubicación imprecisa".
 * - `fuera`: no se habilita la captura.
 */
export type ResultadoRadio = 'dentro' | 'impreciso' | 'fuera';

/** Radio medio de la Tierra (IUGG), en metros. Es una constante física, no un parámetro. */
export const RADIO_TIERRA_M = 6_371_008.8;

const aRadianes = (grados: number) => (grados * Math.PI) / 180;
const aGrados = (radianes: number) => (radianes * 180) / Math.PI;

/** Normaliza un ángulo a [0, 360). */
function normalizar(grados: number): number {
  const r = grados % 360;
  if (r >= 0) return r + 0; // `+ 0` convierte -0 en 0
  const positivo = r + 360;
  return positivo >= 360 ? 0 : positivo; // un negativo minúsculo redondea a 360
}

function esCoordenadaValida(c: Coordenada): boolean {
  return (
    Number.isFinite(c.lat) &&
    Number.isFinite(c.lng) &&
    Math.abs(c.lat) <= 90 &&
    Math.abs(c.lng) <= 180
  );
}

/** Distancia sobre la superficie terrestre, en metros (haversine). */
export function distanciaM(a: Coordenada, b: Coordenada): number {
  const dLat = aRadianes(b.lat - a.lat);
  const dLng = aRadianes(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(a.lat)) * Math.cos(aRadianes(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h))) + 0; // sin -0
}

/**
 * Decide si la posición medida habilita la captura en un punto de radio `radioM` (FR-003).
 * Con valores inválidos devuelve `fuera`: nunca habilita por error.
 */
export function dentroDelRadio(
  posicion: PosicionMedida,
  punto: Coordenada,
  radioM: number,
): ResultadoRadio {
  if (!esCoordenadaValida(posicion) || !esCoordenadaValida(punto)) return 'fuera';
  if (!Number.isFinite(posicion.precisionM) || posicion.precisionM < 0) return 'fuera';
  if (!Number.isFinite(radioM) || radioM <= 0) return 'fuera';

  const distancia = distanciaM(posicion, punto);
  if (posicion.precisionM <= radioM) return distancia <= radioM ? 'dentro' : 'fuera';
  return distancia <= posicion.precisionM ? 'impreciso' : 'fuera';
}

/** Rumbo inicial de `a` hacia `b`, en grados desde el norte, en [0, 360). */
export function rumbo(a: Coordenada, b: Coordenada): number {
  const lat1 = aRadianes(a.lat);
  const lat2 = aRadianes(b.lat);
  const dLng = aRadianes(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizar(aGrados(Math.atan2(y, x)));
}

/** Diferencia entre dos ángulos por el camino corto, en [0, 180]. */
export function diferenciaAngulo(a: number, b: number): number {
  const d = normalizar(a - b);
  return d > 180 ? 360 - d : d;
}

/** El punto a `metros` de `origen` en la dirección `direccion` (grados desde el norte). */
export function desplazar(origen: Coordenada, direccion: number, metros: number): Coordenada {
  const delta = metros / RADIO_TIERRA_M;
  const theta = aRadianes(direccion);
  const lat1 = aRadianes(origen.lat);
  const lng1 = aRadianes(origen.lng);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(delta) + Math.cos(lat1) * Math.sin(delta) * Math.cos(theta),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(lat1),
      Math.cos(delta) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { lat: aGrados(lat2), lng: ((aGrados(lng2) + 540) % 360) - 180 };
}

/** Anillo GeoJSON: pares `[lng, lat]`; el primero y el último son iguales. */
export type AnilloGeoJson = readonly (readonly [number, number])[];
/** Área de una obra (GeoJSON `Polygon` o `MultiPolygon`), como la guarda `obras.area` (D-60). */
export type AreaGeoJson =
  | { readonly type: 'Polygon'; readonly coordinates: readonly AnilloGeoJson[] }
  | { readonly type: 'MultiPolygon'; readonly coordinates: readonly (readonly AnilloGeoJson[])[] };

function poligonos(area: AreaGeoJson): readonly (readonly AnilloGeoJson[])[] {
  return area.type === 'Polygon' ? [area.coordinates] : area.coordinates;
}

function dentroDelAnillo(c: Coordenada, anillo: AnilloGeoJson): boolean {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi = 0, yi = 0] = anillo[i] ?? [];
    const [xj = 0, yj = 0] = anillo[j] ?? [];
    if (yi > c.lat !== yj > c.lat && c.lng < ((xj - xi) * (c.lat - yi)) / (yj - yi) + xi)
      dentro = !dentro;
  }
  return dentro;
}

/** Distancia en metros de `c` al segmento `a`-`b`, en una proyección local equirectangular. */
function distanciaASegmentoM(c: Coordenada, a: readonly number[], b: readonly number[]): number {
  const kLat = (Math.PI / 180) * RADIO_TIERRA_M;
  const kLng = kLat * Math.cos(aRadianes(c.lat));
  const ax = ((a[0] ?? 0) - c.lng) * kLng;
  const ay = ((a[1] ?? 0) - c.lat) * kLat;
  const bx = ((b[0] ?? 0) - c.lng) * kLng;
  const by = ((b[1] ?? 0) - c.lat) * kLat;
  const dx = bx - ax;
  const dy = by - ay;
  const largo2 = dx * dx + dy * dy;
  const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function areaValida(area: AreaGeoJson): boolean {
  return poligonos(area).every((p) => p.length > 0 && p.every((anillo) => anillo.length >= 4));
}

/**
 * Si la coordenada está dentro del área (D-60). Los huecos cuentan como fuera, como manda GeoJSON,
 * y el borde cuenta como dentro. Con una coordenada o un área inválidas devuelve `false`.
 */
export function dentroDelArea(c: Coordenada, area: AreaGeoJson): boolean {
  if (!esCoordenadaValida(c) || !areaValida(area)) return false;
  for (const [exterior, ...huecos] of poligonos(area)) {
    if (!exterior || !dentroDelAnillo(c, exterior)) continue;
    if (!huecos.some((h) => dentroDelAnillo(c, h))) return true;
  }
  // El borde exacto cuenta como dentro.
  return distanciaAlBordeM(c, area) === 0;
}

/**
 * Distancia mínima en metros de la coordenada al borde del área, por dentro o por fuera (D-60).
 * Con valores inválidos devuelve `Infinity`: nunca acerca un punto por error.
 */
export function distanciaAlBordeM(c: Coordenada, area: AreaGeoJson): number {
  if (!esCoordenadaValida(c) || !areaValida(area)) return Number.POSITIVE_INFINITY;
  let minima = Number.POSITIVE_INFINITY;
  for (const poligono of poligonos(area))
    for (const anillo of poligono)
      for (let i = 0; i + 1 < anillo.length; i++) {
        const a = anillo[i];
        const b = anillo[i + 1];
        if (a && b) minima = Math.min(minima, distanciaASegmentoM(c, a, b));
      }
  return minima;
}
