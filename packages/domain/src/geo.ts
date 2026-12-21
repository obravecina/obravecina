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

// ---------------------------------------------------------------------------------------------
// Validación del área que llega por la API o el CSV (008, D-123, FR-003).
// ---------------------------------------------------------------------------------------------

export interface LimitesArea {
  /** `obra.area_max_vertices`. */
  readonly maxVertices: number;
  /** `obra.area_max_km2`. */
  readonly maxKm2: number;
}

export interface PoligonoGeoJson {
  readonly type: 'Polygon';
  readonly coordinates: readonly AnilloGeoJson[];
}

export interface ErrorArea {
  readonly puntero: string;
  readonly codigo: string;
  readonly detalle: string;
}

export type ResultadoArea =
  | { readonly ok: true; readonly area: PoligonoGeoJson; readonly km2: number }
  | { readonly ok: false; readonly errores: readonly ErrorArea[] };

type Posicion = readonly [number, number];

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Superficie con signo de un anillo, en km² sobre la esfera (positiva si es antihoraria). */
function superficieAnilloKm2(anillo: readonly Posicion[]): number {
  let suma = 0;
  for (let i = 0; i + 1 < anillo.length; i++) {
    const [x1, y1] = anillo[i] as Posicion;
    const [x2, y2] = anillo[i + 1] as Posicion;
    suma += aRadianes(x2 - x1) * (2 + Math.sin(aRadianes(y1)) + Math.sin(aRadianes(y2)));
  }
  return -(suma * RADIO_TIERRA_M ** 2) / 2 / 1e6; // Σ(Δλ)(…) es positiva en sentido horario
}

function cruz(o: Posicion, a: Posicion, b: Posicion): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function enSegmento(a: Posicion, b: Posicion, p: Posicion): boolean {
  return (
    Math.min(a[0], b[0]) <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] &&
    p[1] <= Math.max(a[1], b[1])
  );
}

/** Si los segmentos `ab` y `cd` se tocan o se cruzan en algún punto. */
function segmentosSeTocan(a: Posicion, b: Posicion, c: Posicion, d: Posicion): boolean {
  const d1 = cruz(a, b, c);
  const d2 = cruz(a, b, d);
  const d3 = cruz(c, d, a);
  const d4 = cruz(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0)))
    return true;
  return (
    (d1 === 0 && enSegmento(a, b, c)) ||
    (d2 === 0 && enSegmento(a, b, d)) ||
    (d3 === 0 && enSegmento(c, d, a)) ||
    (d4 === 0 && enSegmento(c, d, b))
  );
}

interface Segmento {
  readonly anillo: number;
  readonly indice: number;
  readonly a: Posicion;
  readonly b: Posicion;
}

/** Índices de los anillos que se cortan a sí mismos o entre sí. */
function anillosAutointersectados(anillos: readonly (readonly Posicion[])[]): Set<number> {
  const segmentos: Segmento[] = [];
  anillos.forEach((anillo, r) => {
    for (let i = 0; i + 1 < anillo.length; i++)
      segmentos.push({
        anillo: r,
        indice: i,
        a: anillo[i] as Posicion,
        b: anillo[i + 1] as Posicion,
      });
  });
  const malos = new Set<number>();
  for (let i = 0; i < segmentos.length; i++) {
    const s = segmentos[i] as Segmento;
    for (let j = i + 1; j < segmentos.length; j++) {
      const t = segmentos[j] as Segmento;
      if (s.anillo === t.anillo) {
        const largo = (anillos[s.anillo] as readonly Posicion[]).length - 1;
        const vecinos = t.indice - s.indice === 1 || (s.indice === 0 && t.indice === largo - 1);
        if (vecinos) continue; // comparten un extremo por construcción
      }
      if (segmentosSeTocan(s.a, s.b, t.a, t.b)) {
        malos.add(s.anillo);
        malos.add(t.anillo);
      }
    }
  }
  return malos;
}

/**
 * Valida el `area` de una obra: GeoJSON `Polygon` en WGS84 (RFC 7946) con un anillo exterior y
 * huecos opcionales. Devuelve todos los errores a la vez, con punteros JSON bajo `puntero`
 * (por defecto `/area`). Si es válida, devuelve el polígono con el anillo exterior antihorario y
 * los huecos horarios, y su superficie geodésica en km². Los límites vienen del catálogo.
 */
export function validarAreaGeoJson(
  entrada: unknown,
  limites: LimitesArea,
  puntero = '/area',
): ResultadoArea {
  const errores: ErrorArea[] = [];
  const err = (ruta: string, codigo: string, detalle: string) =>
    errores.push({ puntero: ruta, codigo, detalle });

  if (!esObjeto(entrada)) {
    err(puntero, 'formato', 'El área debe ser un objeto GeoJSON.');
    return { ok: false, errores };
  }
  if (entrada.type === 'MultiPolygon') {
    err(
      `${puntero}/type`,
      'geometria_no_admitida',
      'Solo se admite un Polygon, no un MultiPolygon.',
    );
    return { ok: false, errores };
  }
  if (entrada.type !== 'Polygon') {
    err(`${puntero}/type`, 'geometria_no_admitida', 'El tipo de geometría debe ser Polygon.');
    return { ok: false, errores };
  }
  const base = `${puntero}/coordinates`;
  const coordenadas = entrada.coordinates;
  if (coordenadas === undefined || (Array.isArray(coordenadas) && coordenadas.length === 0)) {
    err(base, 'requerido', 'Faltan las coordenadas del polígono.');
    return { ok: false, errores };
  }
  if (!Array.isArray(coordenadas)) {
    err(base, 'formato', 'Las coordenadas deben ser un arreglo de anillos.');
    return { ok: false, errores };
  }

  const anillosOk: Posicion[][] = [];
  const indicesOk: number[] = [];
  let vertices = 0;
  coordenadas.forEach((anillo: unknown, r) => {
    const ruta = `${base}/${r}`;
    if (!Array.isArray(anillo)) {
      err(ruta, 'formato', 'Cada anillo debe ser un arreglo de posiciones.');
      return;
    }
    let bien = true;
    let forma = true;
    anillo.forEach((pos: unknown, i) => {
      const rutaPos = `${ruta}/${i}`;
      if (
        !Array.isArray(pos) ||
        pos.length < 2 ||
        pos.length > 2 ||
        typeof pos[0] !== 'number' ||
        typeof pos[1] !== 'number' ||
        !Number.isFinite(pos[0]) ||
        !Number.isFinite(pos[1])
      ) {
        err(rutaPos, 'formato', 'Cada posición debe ser un par [longitud, latitud] de números.');
        bien = false;
        forma = false;
        return;
      }
      if (Math.abs(pos[0]) > 180) {
        err(`${rutaPos}/0`, 'fuera_de_rango', 'La longitud debe estar entre -180 y 180.');
        bien = false;
      }
      if (Math.abs(pos[1]) > 90) {
        err(`${rutaPos}/1`, 'fuera_de_rango', 'La latitud debe estar entre -90 y 90.');
        bien = false;
      }
    });
    if (anillo.length < 4) {
      err(ruta, 'anillo_corto', 'Un anillo necesita al menos 4 posiciones.');
      return;
    }
    vertices += anillo.length - 1;
    if (!forma) return;
    const ps = anillo as Posicion[];
    const primero = ps[0] as Posicion;
    const ultimo = ps[ps.length - 1] as Posicion;
    if (primero[0] !== ultimo[0] || primero[1] !== ultimo[1]) {
      err(ruta, 'poligono_abierto', 'El primer y el último punto del anillo deben ser iguales.');
      return;
    }
    if (!bien) return;
    anillosOk.push(ps);
    indicesOk.push(r);
  });

  if (vertices > limites.maxVertices)
    err(
      base,
      'demasiados_vertices',
      `El área no puede tener más de ${limites.maxVertices} vértices.`,
    );

  // Orientación y superficie solo tienen sentido con anillos bien formados y sin cortes.
  const malos = anillosAutointersectados(anillosOk);
  malos.forEach((k) =>
    err(
      `${base}/${indicesOk[k]}`,
      'poligono_autointersectado',
      'El anillo se cruza consigo mismo o con otro.',
    ),
  );

  if (errores.length > 0 || anillosOk.length !== coordenadas.length) return { ok: false, errores };

  const normalizados = anillosOk.map((anillo, k) => {
    const antihorario = superficieAnilloKm2(anillo) > 0;
    return (k === 0) === antihorario ? anillo : [...anillo].reverse();
  });
  const km2 = normalizados.reduce(
    (suma, anillo, k) => suma + (k === 0 ? 1 : -1) * Math.abs(superficieAnilloKm2(anillo)),
    0,
  );
  if (km2 > limites.maxKm2) {
    err(base, 'area_demasiado_grande', `El área no puede superar ${limites.maxKm2} km².`);
    return { ok: false, errores };
  }
  return { ok: true, area: { type: 'Polygon', coordinates: normalizados }, km2 };
}

/** Los ocho rumbos de la brújula. Claves neutras: cada idioma las traduce en su catálogo. */
export const CARDINALES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Cardinal = (typeof CARDINALES)[number];

/** Rumbo en grados desde el norte → el punto cardinal más cercano (sectores de 45°, N centrado en 0°). */
export function cardinal(grados: number): Cardinal {
  if (!Number.isFinite(grados)) return 'N';
  const sector = Math.round(normalizar(grados) / 45) % 8;
  return CARDINALES[sector] as Cardinal;
}
