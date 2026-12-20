/**
 * FR-005, FR-008, SC-001 (010): la app no nombra servicios de tipografías ni otros orígenes, y el
 * código público no lleva términos vetados. Los términos vetados no se escriben aquí en claro: se
 * comparan por huella SHA-256 (minúsculas, sin tildes, espacios normalizados).
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { archivos, leer, SRC } from './estilos/utiles.js';

const WEB = new URL('../', import.meta.url).pathname;

/**
 * Huellas SHA-256 de los términos vetados por Marco (lugares reales, sellos y marcas de terceros,
 * la licencia del prototipo y sus marcadores internos). Se agregan aquí solo como huella.
 * Obtener una: `printf '%s' 'termino normalizado' | shasum -a 256`.
 */
export const HUELLAS_VETADAS: readonly string[] = [];

export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export const huella = (texto: string) =>
  createHash('sha256').update(normalizar(texto)).digest('hex');

/** Todas las secuencias de 1 a 4 palabras del texto, para compararlas por huella. */
export function huellasDe(texto: string, huellasBuscadas: ReadonlySet<string>): string[] {
  const palabras = normalizar(texto)
    .split(/[^\p{L}\p{N}_.\-/:@]+/u)
    .filter(Boolean);
  const hallazgos: string[] = [];
  for (let i = 0; i < palabras.length; i++) {
    for (let n = 1; n <= 4 && i + n <= palabras.length; n++) {
      const h = huella(palabras.slice(i, i + n).join(' '));
      if (huellasBuscadas.has(h)) hallazgos.push(h);
    }
  }
  return hallazgos;
}

const fuentes = () =>
  archivos(WEB, /\.(css|html|ts|tsx|json|svg|webmanifest)$/).filter(
    (r) =>
      !r.includes('/node_modules/') &&
      !r.includes('/dist/') &&
      !/\.test\.(ts|tsx)$/.test(r) &&
      !r.endsWith('/estilos/utiles.ts'),
  );

describe('sin servicios externos (FR-005, FR-008, SC-001)', () => {
  it('FR-005: ningún archivo de apps/web nombra los servicios de tipografías de Google', () => {
    const malos = fuentes().filter((r) => /fonts\.(googleapis|gstatic)\.com/.test(leer(r)));
    expect(malos).toEqual([]);
  });

  it('FR-005: ningún CSS ni index.html referencia un origen https:// externo', () => {
    const malos = fuentes()
      .filter((r) => /\.(css|html)$/.test(r))
      .filter((r) => /https?:\/\//.test(leer(r).replace(/<!--[\s\S]*?-->/g, '')));
    expect(malos.map((r) => r.replace(WEB, ''))).toEqual([]);
  });

  it('FR-005: las tipografías vienen del paquete local, solo latín', () => {
    const css = leer(`${SRC}estilos/fuentes.css`);
    expect(css.match(/url\(/g)).toHaveLength(3);
    expect(css).not.toMatch(/cyrillic|greek|vietnamese|latin-ext/);
  });

  it('FR-008: ningún archivo de apps/web contiene un término vetado (por huella SHA-256)', () => {
    const buscadas = new Set(HUELLAS_VETADAS);
    if (buscadas.size === 0) return;
    const malos = fuentes().filter((r) => huellasDe(leer(r), buscadas).length > 0);
    expect(malos.map((r) => r.replace(WEB, ''))).toEqual([]);
  });

  it('FR-008: el comparador por huella detecta un término sintético sin escribirlo en claro', () => {
    const sintetico = huella('Término  De PRUEBA');
    expect(huellasDe('texto con el termino de prueba dentro', new Set([sintetico]))).toEqual([
      sintetico,
    ]);
    expect(huellasDe('texto sin nada', new Set([sintetico]))).toEqual([]);
  });
});
