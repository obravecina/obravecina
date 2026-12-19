import type { IdiomaProblema } from '@obravecina/domain';
import { en } from './en.js';
import { es, type CatalogoProblemas } from './es.js';

const CATALOGOS: Readonly<Record<IdiomaProblema, CatalogoProblemas>> = { es, en };

export function catalogo(idioma: IdiomaProblema): CatalogoProblemas {
  return CATALOGOS[idioma];
}

/** `es` si el primer idioma de `Accept-Language` empieza por `es`; `en` en cualquier otro caso. */
export function idiomaDeAccept(encabezado: string | null | undefined): IdiomaProblema {
  const primero = encabezado?.split(',')[0]?.split(';')[0]?.trim().toLowerCase();
  if (!primero) return 'es';
  return primero.startsWith('es') ? 'es' : 'en';
}
