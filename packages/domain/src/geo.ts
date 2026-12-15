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
