/**
 * Catálogo en español (idioma por defecto). Es la referencia: define todas las claves.
 * Constitución, principio IX: ningún texto fijo en el código.
 */
export const es = {
  app: {
    nombre: 'ObraVecina',
    titulo: 'ObraVecina: opina sobre las obras de tu barrio',
  },
  inicio: {
    instrucciones: 'Toma una foto desde un punto fijo y cuéntanos qué te parece la obra.',
    sinCuenta: 'No necesitas crear una cuenta.',
  },
  idioma: {
    selector: 'Idioma',
  },
} as const;

/** Misma forma que el catálogo en español, con cualquier texto como valor. */
export type Catalogo = Textos<typeof es>;
type Textos<T> = { readonly [K in keyof T]: T[K] extends string ? string : Textos<T[K]> };
