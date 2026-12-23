import type { ZonaMapa } from './zonas.js';
export type CopiaZona = Omit<ZonaMapa, 'pmtilesUrl'> & { clave: string };
/** Rectángulo inicial del mapa de demostración. Cubre los puntos inventados de las semillas. */
export const ZONA_DEMO = {
  oeste: -77.05,
  sur: -12.12,
  este: -77.01,
  norte: -12.08,
  lng: -77.03,
  lat: -12.1,
} as const;

export const MAPA_PMTILES = '/mapas/demostracion.pmtiles';

export function bboxDeZona(zona: typeof ZONA_DEMO = ZONA_DEMO): string {
  return `${zona.oeste},${zona.sur},${zona.este},${zona.norte}`;
}

/** Más allá de esta distancia al punto más cercano no se muestran distancias (a 6194 km no sirven). */
export const UMBRAL_LEJOS_M = 50_000;

/**
 * Constante de presentación (011 D-163, nota del principio XIII): fuera del radio y hasta
 * `FACTOR_ACERCANDOSE × punto.radioM` el indicador dice «Acercándote». No habilita ni valida nada.
 */
export const FACTOR_ACERCANDOSE = 4;

/** Último nivel de zoom del extracto que se documenta en docs/mapas.md (`--maxzoom=15`). */
export const ZOOM_MAX_EXTRACTO = 15;

export interface CentroMapa {
  readonly lng: number;
  readonly lat: number;
  readonly zoom: number;
}

export type ConfigMapa =
  | { readonly modo: 'demo' }
  | {
      readonly modo: 'real';
      readonly copia?: CopiaZona;
      readonly pmtilesUrl: string;
      /** Plantilla `…/{fontstack}/{range}.pbf`; sin ella el mapa real no dibuja textos. */
      readonly glyphsUrl?: string;
      readonly centro?: CentroMapa;
    };

/** Ruta del mismo origen (`/mapas/…`): nunca `//host`, `http(s)://` ni otro esquema. */
export function rutaMismoOrigen(valor: unknown): string | undefined {
  if (typeof valor !== 'string') return undefined;
  const v = valor.trim();
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('\\')) return undefined;
  const control = [...v].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  if (control || /^\/+[a-z][a-z0-9+.-]*:/i.test(v)) return undefined;
  return v;
}

function leerCentro(valor: unknown): CentroMapa | undefined {
  if (typeof valor !== 'string') return undefined;
  const partes = valor.split(',').map((s) => Number(s.trim()));
  if (partes.length !== 3 || partes.some((n) => !Number.isFinite(n))) return undefined;
  const [lng, lat, zoom] = partes as [number, number, number];
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90 || zoom < 0 || zoom > 22) return undefined;
  return { lng, lat, zoom };
}

/**
 * Lee `VITE_MAPA_PMTILES_URL`, `VITE_MAPA_GLYPHS_URL` y `VITE_MAPA_CENTRO` (en el build). Si falta
 * el PMTiles o la ruta no es del mismo origen, vuelve sola al mapa de demostración. Las demás
 * variables inválidas se ignoran: un centro mal escrito no debe tumbar el mapa.
 */
export function leerConfigMapa(env: Readonly<Record<string, unknown>>): ConfigMapa {
  const pmtilesUrl = rutaMismoOrigen(env.VITE_MAPA_PMTILES_URL);
  if (pmtilesUrl === undefined) return { modo: 'demo' };
  const glyphs = rutaMismoOrigen(env.VITE_MAPA_GLYPHS_URL);
  const glyphsUrl =
    glyphs !== undefined && glyphs.includes('{fontstack}') && glyphs.includes('{range}')
      ? glyphs
      : undefined;
  const centro = leerCentro(env.VITE_MAPA_CENTRO);
  return {
    modo: 'real',
    pmtilesUrl,
    ...(glyphsUrl === undefined ? {} : { glyphsUrl }),
    ...(centro === undefined ? {} : { centro }),
  };
}

export function configMapa(): ConfigMapa {
  // Solo las variables del mapa: pasar `import.meta.env` entero haría que Vite lo incrustara
  // completo en el build, con VITE_DIFUMINADO_FALSO incluida (la guarda T054 lo impide).
  return leerConfigMapa({
    VITE_MAPA_PMTILES_URL: import.meta.env.VITE_MAPA_PMTILES_URL,
    VITE_MAPA_GLYPHS_URL: import.meta.env.VITE_MAPA_GLYPHS_URL,
    VITE_MAPA_CENTRO: import.meta.env.VITE_MAPA_CENTRO,
  });
}

/** Rectángulo de ±`delta` grados alrededor del centro (por defecto, unos 4 km de lado). */
export function bboxAlrededor(centro: Pick<CentroMapa, 'lng' | 'lat'>, delta = 0.02): string {
  return `${centro.lng - delta},${centro.lat - delta},${centro.lng + delta},${centro.lat + delta}`;
}
