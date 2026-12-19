import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Extrae del catálogo las claves `insertar.*` (D-102). El marco insertable es un script clásico
 * sin i18next ni React: solo lleva este extracto, no los catálogos completos.
 */

type Arbol = { readonly [clave: string]: string | Arbol };
export type Extracto = Readonly<Record<'es' | 'en', Readonly<Record<string, string>>>>;

function aplanar(arbol: Arbol, prefijo = ''): [string, string][] {
  return Object.entries(arbol).flatMap(([clave, valor]) =>
    typeof valor === 'string'
      ? [[`${prefijo}${clave}`, valor] as [string, string]]
      : aplanar(valor, `${prefijo}${clave}.`),
  );
}

/** Claves `insertar.*` de un catálogo, sin el prefijo `insertar.`. */
function delMarco(catalogo: Arbol): Record<string, string> {
  const sub = catalogo['insertar'];
  if (sub === undefined || typeof sub === 'string') return {};
  return Object.fromEntries(aplanar(sub));
}

/** Falla si una clave está en un idioma y no en el otro. */
export function extraerInsertar(es: Arbol, en: Arbol): Extracto {
  const textosEs = delMarco(es);
  const textosEn = delMarco(en);
  const faltanEn = Object.keys(textosEs).filter((k) => !(k in textosEn));
  const faltanEs = Object.keys(textosEn).filter((k) => !(k in textosEs));
  if (faltanEn.length > 0 || faltanEs.length > 0) {
    throw new Error(
      `insertar.*: faltan en en.ts [${faltanEn.join(', ')}] y en es.ts [${faltanEs.join(', ')}]`,
    );
  }
  return { es: textosEs, en: textosEn };
}

export function generarFuente(extracto: Extracto): string {
  return (
    '// Generado por tools/i18n/extraer-insertar.ts desde las claves insertar.* de es.ts y en.ts.\n' +
    '// No se edita a mano: corre `pnpm i18n:insertar`.\n' +
    `export const textos = ${JSON.stringify(extracto, null, 2)} as const;\n`
  );
}

async function main(): Promise<void> {
  const { es } = await import('../../apps/web/src/i18n/es.js');
  const { en } = await import('../../apps/web/src/i18n/en.js');
  const destino = fileURLToPath(
    new URL('../../apps/web/src/insertar/textos.generados.ts', import.meta.url),
  );
  writeFileSync(destino, generarFuente(extraerInsertar(es as Arbol, en as Arbol)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
