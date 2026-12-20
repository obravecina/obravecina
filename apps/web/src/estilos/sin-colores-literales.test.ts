/** FR-001 (010): ningún color literal fuera de tokens.css. */
import { describe, expect, it } from 'vitest';
import { archivos, leer, SRC } from './utiles.js';

/**
 * Hojas heredadas de la 005/009 que todavía traen su paleta verde. Se migran con las pantallas que
 * las usan (Lote 2: alta del doble factor); cuando una se migra, se quita de esta lista.
 */
const PENDIENTES_DE_MIGRAR = ['/panel/entrar.css'];
/** El marco insertable (007) es otro build, sin acceso a tokens.css; lleva su propia paleta neutra. */
const APARTE = ['/insertar/estilos.css'];

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

describe('sin colores literales (FR-001)', () => {
  it('FR-001: los CSS de apps/web/src (salvo tokens.css) solo usan var(--…)', () => {
    const malos = archivos(SRC, /\.css$/)
      .filter((r) => !r.endsWith('/estilos/tokens.css'))
      .filter((r) => ![...PENDIENTES_DE_MIGRAR, ...APARTE].some((p) => r.endsWith(p)))
      .filter((r) => COLOR.test(leer(r).replace(/\/\*[\s\S]*?\*\//g, '')));
    expect(malos).toEqual([]);
  });

  it('FR-001: ningún style={…} ni fill/stroke de SVG en .tsx lleva un color literal', () => {
    const malos = archivos(SRC, /\.tsx$/)
      .filter((r) => !/\.test\.tsx$/.test(r))
      .filter((r) => {
        const t = leer(r);
        const estilos = [...t.matchAll(/style=\{\{[\s\S]*?\}\}/g)].map((m) => m[0]);
        const svg = [...t.matchAll(/\b(?:fill|stroke)=("[^"]*"|\{[^}]*\})/g)].flatMap((m) =>
          m[1] ? [m[1]] : [],
        );
        return [...estilos, ...svg].some((x) => COLOR.test(x));
      });
    expect(malos).toEqual([]);
  });
});
