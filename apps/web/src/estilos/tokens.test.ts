/** FR-001, FR-003, FR-004 (010): tokens exactos y reglas globales de foco y movimiento. */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { leer, SRC, tokensDeColor } from './utiles.js';

const COLORES: Record<string, string> = {
  '--marino': '#0b2a5b',
  '--noche': '#0b1f45',
  '--real': '#123a7a',
  '--profundo': '#071a3a',
  '--cielo': '#8fb3e8',
  '--azgris': '#4a5b7a',
  '--niebla': '#b9c6de',
  '--dorado': '#d4a437',
  '--tinta': '#8a6410',
  '--fondo': '#f5f7fb',
  '--s1': '#ffffff',
  '--s2': '#eef3fa',
  '--s3': '#e6ecf5',
  '--linea': '#d9e1ee',
  '--trazo': '#cbd5e1',
  '--coral': '#b3261e',
};

const OTROS: Record<string, string> = {
  '--radio-s': '6px',
  '--radio-m': '8px',
  '--radio-l': '12px',
  '--radio-xl': '16px',
  '--radio-pildora': '999px',
  '--esp-1': '4px',
  '--esp-2': '6px',
  '--esp-3': '8px',
  '--esp-4': '12px',
  '--esp-5': '16px',
  '--esp-6': '24px',
  '--esp-7': '32px',
  '--esp-8': '48px',
  '--letra-titulo': "'Space Grotesk Variable', system-ui, sans-serif",
  '--letra-texto': "'Inter Variable', system-ui, sans-serif",
  '--letra-mono': "'Noto Sans Mono Variable', ui-monospace, Menlo, monospace",
  '--tam-xs': '0.8125rem',
  '--tam-s': '0.875rem',
  '--tam-m': '1rem',
  '--tam-l': '1.125rem',
  '--tam-xl': '1.375rem',
  '--tam-2xl': '1.75rem',
  '--alto-tactil': '44px',
  '--sombra-1': '0 1px 2px rgb(11 31 69 / 0.08)',
  '--ancho-max': '72rem',
  '--tinta-texto': 'var(--noche)',
};

describe('tokens de diseño (FR-001)', () => {
  const css = leer(join(SRC, 'estilos/tokens.css'));
  const colores = tokensDeColor();

  it.each(Object.entries(COLORES))('FR-001: %s vale %s', (nombre, valor) => {
    expect(colores[nombre]).toBe(valor);
  });

  it.each(Object.entries(OTROS))('FR-001: %s vale %s', (nombre, valor) => {
    const m = new RegExp(`${nombre}:\\s*([^;]+);`).exec(css);
    expect(m?.[1]?.trim()).toBe(valor);
  });
});

describe('base.css (FR-003, FR-004)', () => {
  const base = leer(join(SRC, 'estilos/base.css'));

  it('FR-003: el foco visible es un contorno de 2 px', () => {
    expect(base).toMatch(
      /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--foco, var\(--real\)\)/,
    );
  });

  it('FR-003: sobre fondos oscuros el foco es dorado y hay regla de colores forzados', () => {
    expect(base).toMatch(/\.sobre-oscuro\s*\{[^}]*--foco:\s*var\(--dorado\)/);
    expect(base).toMatch(/@media \(forced-colors: active\)[\s\S]*outline-color:\s*Highlight/);
  });

  it('FR-004: movimiento reducido apaga animaciones y transiciones', () => {
    expect(base).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/,
    );
    expect(base).toMatch(/transition: none !important/);
  });
});
