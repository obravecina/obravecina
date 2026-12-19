import { describe, expectTypeOf, it } from 'vitest';
import type { EntradaInstantanea, InstantaneaPublica } from './pagina-publica.js';

/**
 * FR-008 y D-93: ni la entrada ni la instantánea pública admiten un campo de comentario, código de
 * caso, motivo de propuesta, `creada_por`, cita, captura, id anónimo o dato de funcionario. Es una
 * prueba de tipo: si alguien agrega uno, `pnpm typecheck` falla.
 */

/** Todas las claves de un tipo, a cualquier profundidad (arreglos, objetos y registros). */
type Claves<T> = T extends Date
  ? never
  : T extends readonly (infer U)[]
    ? Claves<U>
    : T extends object
      ? { [K in keyof T & string]: K | Claves<T[K]> }[keyof T & string]
      : never;

/** Fragmentos prohibidos en el nombre de un campo, sin distinguir mayúsculas ni guiones bajos. */
type Prohibido =
  | 'comentario'
  | 'codigocaso'
  | 'casoid'
  | 'idcaso'
  | 'motivo'
  | 'creadapor'
  | 'cita'
  | 'capturaid'
  | 'anonimo'
  | 'funcionario';

type Normalizada<K extends string> = Lowercase<K extends `${infer A}_${infer B}` ? `${A}${B}` : K>;

/** «caso» solo cuenta como palabra entera (no como parte de «pocasOpiniones»). */
type ClavesProhibidas<T> = {
  [K in Claves<T>]: Normalizada<K> extends `${string}${Prohibido}${string}` | 'caso' | 'casos'
    ? K
    : never;
}[Claves<T>];

describe('FR-008: la instantánea no tiene campos privados', () => {
  it('FR-008: EntradaInstantanea no tiene campos de comentario, caso, propuesta ni funcionario', () => {
    expectTypeOf<ClavesProhibidas<EntradaInstantanea>>().toBeNever();
  });

  it('FR-008: InstantaneaPublica no tiene campos de comentario, caso, propuesta ni funcionario', () => {
    expectTypeOf<ClavesProhibidas<InstantaneaPublica>>().toBeNever();
  });

  it('FR-008: la prueba de tipo sí detecta un campo prohibido', () => {
    type Con = { readonly respuestas: readonly { readonly creada_por: string }[] };
    expectTypeOf<ClavesProhibidas<Con>>().toEqualTypeOf<'creada_por'>();
    type ConCita = { readonly x: { readonly citaFragmento: string } };
    expectTypeOf<ClavesProhibidas<ConCita>>().toEqualTypeOf<'citaFragmento'>();
  });
});
