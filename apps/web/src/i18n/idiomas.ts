/**
 * Idiomas disponibles. El nombre de cada idioma va en su propio idioma (autónimo),
 * por eso no pasa por el catálogo.
 */
export const IDIOMAS = {
  es: { corto: 'ES', nombre: 'Español', htmlLang: 'es-PE' },
  en: { corto: 'EN', nombre: 'English', htmlLang: 'en' },
} as const;

export type Idioma = keyof typeof IDIOMAS;

export const IDIOMA_POR_DEFECTO: Idioma = 'es';
export const CLAVE_IDIOMA_GUARDADO = 'obravecina.idioma';

export function esIdioma(valor: unknown): valor is Idioma {
  return typeof valor === 'string' && Object.hasOwn(IDIOMAS, valor);
}

/**
 * Elige el idioma: primero el que la persona eligió antes, luego el primero de sus
 * idiomas del navegador que tengamos, y si no, español.
 */
export function detectarIdioma(
  guardado: string | null | undefined,
  preferidosNavegador: readonly string[],
): Idioma {
  if (esIdioma(guardado)) return guardado;
  for (const etiqueta of preferidosNavegador) {
    const base = etiqueta.split('-')[0]?.toLowerCase();
    if (esIdioma(base)) return base;
  }
  return IDIOMA_POR_DEFECTO;
}
