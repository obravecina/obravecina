/**
 * FR-005, SC-001 (010): la app no nombra servicios de tipografías ni otros orígenes. La revisión de
 * términos vetados (FR-008) no la hace esta prueba: se corre en local antes de abrir el PR.
 */
import { describe, expect, it } from 'vitest';
import { archivos, leer, SRC } from './estilos/utiles.js';

const WEB = new URL('../', import.meta.url).pathname;

const fuentes = () =>
  archivos(WEB, /\.(css|html|ts|tsx|json|svg|webmanifest)$/).filter(
    (r) =>
      !r.includes('/node_modules/') &&
      !r.includes('/dist/') &&
      !/\.test\.(ts|tsx)$/.test(r) &&
      !r.endsWith('/estilos/utiles.ts'),
  );

describe('sin servicios externos (FR-005, SC-001)', () => {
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
});
