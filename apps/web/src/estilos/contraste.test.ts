/** FR-002, SC-002 (010): los pares de color permitidos cumplen WCAG 2.2 AA (fórmula de luminancia). */
import { describe, expect, it } from 'vitest';
import { tokensDeColor } from './utiles.js';

const t = tokensDeColor();
const BLANCO = '#ffffff';

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

export function razon(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** [texto, fondos, mínimo]: 4,5 para texto; 3 para bordes y elementos gráficos. */
const PARES: readonly [string, readonly string[], number][] = [
  ['--noche', ['--fondo', '--s1'], 4.5],
  ['--azgris', ['--fondo', '--s1', '--s2', '--s3'], 4.5],
  ['--real', ['--s1', '--fondo', '--s2'], 4.5],
  ['blanco', ['--marino', '--real', '--profundo'], 4.5],
  ['--tinta', ['--s1', '--fondo'], 4.5],
  ['--dorado', ['--profundo', '--marino'], 4.5],
  ['--noche', ['--dorado'], 4.5],
  ['--cielo', ['--profundo'], 4.5],
  ['--niebla', ['--profundo'], 4.5],
  ['--coral', ['--s1', '--fondo'], 4.5],
  ['--noche', ['--ambar-fondo'], 4.5],
  // Bordes de controles y foco (3:1).
  ['--azgris', ['--fondo', '--s1', '--s2'], 3],
  ['--real', ['--fondo', '--s1'], 3],
  ['--dorado', ['--profundo', '--marino'], 3],
  ['--ambar-borde', ['--ambar-fondo', '--s1', '--fondo'], 3],
  ['--coral', ['--s1', '--fondo'], 3],
];

const color = (n: string): string => {
  const c = n === 'blanco' ? BLANCO : t[n];
  if (c === undefined) throw new Error(`token desconocido: ${n}`);
  return c;
};

describe('contraste de los pares permitidos (FR-002, SC-002)', () => {
  for (const [texto, fondos, minimo] of PARES) {
    for (const fondo of fondos) {
      it(`FR-002, FR-019: ${texto} sobre ${fondo} ≥ ${minimo}`, () => {
        expect(razon(color(texto), color(fondo))).toBeGreaterThanOrEqual(minimo);
      });
    }
  }

  it('FR-002: los pares prohibidos de verdad fallan AA (dorado, línea, trazo, niebla sobre claros)', () => {
    for (const n of ['--dorado', '--linea', '--trazo', '--niebla']) {
      expect(razon(color(n), color('--s1')), n).toBeLessThan(3);
    }
  });
});
