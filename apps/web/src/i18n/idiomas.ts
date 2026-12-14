/**
 * Idiomas disponibles. El nombre de cada idioma va en su propio idioma (autónimo),
 * por eso no pasa por el catálogo.
 */
export const IDIOMAS = {
  es: { corto: 'ES', nombre: 'Español', htmlLang: 'es-PE' },
  en: { corto: 'EN', nombre: 'English', htmlLang: 'en' },
} as const;

export type Idioma = keyof typeof IDIOMAS;

/** Constitución, principio IX: español si el navegador está en español, inglés en cualquier otro caso. */
export const IDIOMA_POR_DEFECTO: Idioma = 'en';
export const CLAVE_IDIOMA_GUARDADO = 'obravecina.idioma';
export const PARAMETRO_IDIOMA = 'lang';

export function esIdioma(valor: unknown): valor is Idioma {
  return typeof valor === 'string' && Object.hasOwn(IDIOMAS, valor);
}

export interface PistasDeIdioma {
  /** Valor de `?lang=` en la URL. */
  readonly consulta?: string | null | undefined;
  /** Elección guardada con el selector ES/EN. */
  readonly guardado?: string | null | undefined;
  /** `navigator.languages`, en orden de preferencia. */
  readonly navegador: readonly string[];
}

/**
 * Elige el idioma, en este orden:
 * 1. `?lang=es` o `?lang=en` en la URL.
 * 2. La elección guardada con el selector.
 * 3. El idioma principal del navegador: español si es español, inglés en cualquier otro caso.
 */
export function detectarIdioma({ consulta, guardado, navegador }: PistasDeIdioma): Idioma {
  const pedido = consulta?.trim().toLowerCase();
  if (esIdioma(pedido)) return pedido;
  if (esIdioma(guardado)) return guardado;
  const principal = navegador[0]?.split('-')[0]?.toLowerCase();
  return principal === 'es' ? 'es' : IDIOMA_POR_DEFECTO;
}

/** Devuelve la misma URL con `?lang=` apuntando al idioma, sin tocar el resto. */
export function urlConIdioma(href: string, idioma: Idioma): string {
  const url = new URL(href);
  url.searchParams.set(PARAMETRO_IDIOMA, idioma);
  return url.toString();
}
