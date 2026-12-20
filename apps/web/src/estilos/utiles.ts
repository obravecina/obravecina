import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const SRC = new URL('../', import.meta.url).pathname;

export function archivos(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta, ext);
    return ext.test(nombre) ? [ruta] : [];
  });
}

export const leer = (ruta: string) => readFileSync(ruta, 'utf8');

/** Tokens de color de `tokens.css` como `{ nombre: '#rrggbb' }`. */
export function tokensDeColor(): Record<string, string> {
  const css = leer(join(SRC, 'estilos/tokens.css'));
  return Object.fromEntries(
    [...css.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [
      String(m[1]),
      String(m[2]).toLowerCase(),
    ]),
  );
}
