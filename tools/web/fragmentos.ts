/**
 * Verifica el bundle de la web (010, FR-014, SC-004): `uqr` (el QR del alta del doble factor) va en
 * un fragmento aparte, cargado bajo demanda, y no en el fragmento de entrada ni en lo que este
 * importa de forma estática.
 *
 * Uso: `pnpm fragmentos:verificar` después de `pnpm build` (lee `apps/web/dist/.vite/manifest.json`).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { verificarPrecache } from './precache.js';

export interface EntradaManifiesto {
  readonly file: string;
  readonly isEntry?: boolean;
  readonly imports?: readonly string[];
  readonly dynamicImports?: readonly string[];
}
export type Manifiesto = Readonly<Record<string, EntradaManifiesto>>;

export const MANIFIESTO = 'apps/web/dist/.vite/manifest.json';
const esUqr = (clave: string) => /[\\/]uqr[\\/]/.test(clave);

/** Claves del fragmento de entrada y de todo lo que importa de forma estática. */
export function fragmentoInicial(manifiesto: Manifiesto): Set<string> {
  const vistas = new Set<string>();
  const pendientes = Object.entries(manifiesto)
    .filter(([, e]) => e.isEntry)
    .map(([clave]) => clave);
  for (let clave = pendientes.pop(); clave !== undefined; clave = pendientes.pop()) {
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    pendientes.push(...(manifiesto[clave]?.imports ?? []));
  }
  return vistas;
}

/** Devuelve los problemas encontrados (lista vacía si todo está bien) y el archivo de `uqr`. */
export function verificar(manifiesto: Manifiesto): { problemas: string[]; archivoUqr?: string } {
  const claves = Object.keys(manifiesto).filter(esUqr);
  const archivoUqr = claves.map((c) => manifiesto[c]?.file).find((f) => f !== undefined);
  const problemas: string[] = [];
  if (claves.length === 0)
    problemas.push('uqr no aparece en el manifiesto: ¿se importa bajo demanda?');
  const inicial = fragmentoInicial(manifiesto);
  for (const clave of claves) {
    if (inicial.has(clave)) problemas.push(`uqr está en el fragmento de entrada (${clave})`);
  }
  const cargadoBajoDemanda = Object.values(manifiesto).some((e) =>
    (e.dynamicImports ?? []).some(esUqr),
  );
  if (claves.length > 0 && !cargadoBajoDemanda) problemas.push('nadie importa uqr con import()');
  return archivoUqr === undefined ? { problemas } : { problemas, archivoUqr };
}

function main(): void {
  if (!existsSync(MANIFIESTO)) {
    console.error(`No existe ${MANIFIESTO}: corre pnpm build primero.`);
    process.exit(1);
  }
  const manifiesto = JSON.parse(readFileSync(MANIFIESTO, 'utf8')) as Manifiesto;
  const { problemas, archivoUqr } = verificar(manifiesto);
  if (problemas.length > 0) {
    for (const p of problemas) console.error(p);
    process.exit(1);
  }
  const sw = 'apps/web/dist/sw.js';
  if (!existsSync(sw)) {
    console.error(`No existe ${sw}: corre pnpm build primero.`);
    process.exit(1);
  }
  const mal = verificarPrecache(readFileSync(sw, 'utf8'), archivoUqr);
  if (mal.length > 0) {
    for (const p of mal) console.error(p);
    process.exit(1);
  }
  const bytes = statSync(`apps/web/dist/${archivoUqr}`).size;
  console.log(
    `uqr va aparte en ${archivoUqr} (${bytes} bytes); el fragmento de entrada no lo trae. El precaché no incluye .pmtiles ni .pbf.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
