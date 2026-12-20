/** FR-014, SC-004 (010): `uqr` queda fuera del fragmento de entrada. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fragmentoInicial, MANIFIESTO, verificar, type Manifiesto } from './fragmentos.js';

const UQR = '../../node_modules/.pnpm/uqr@0.1.3/node_modules/uqr/dist/index.mjs';

const sano: Manifiesto = {
  'index.html': { file: 'assets/index.js', isEntry: true, dynamicImports: [UQR, 'src/Otra.tsx'] },
  'src/Otra.tsx': { file: 'assets/Otra.js', imports: ['index.html'] },
  [UQR]: { file: 'assets/dist.js' },
};

describe('fragmentos del build (FR-014, SC-004)', () => {
  it('FR-014: uqr importado con import() y fuera de la entrada pasa', () => {
    expect(verificar(sano)).toEqual({ problemas: [], archivoUqr: 'assets/dist.js' });
  });

  it('FR-014: uqr importado de forma estática por la entrada es un problema', () => {
    const malo: Manifiesto = {
      ...sano,
      'index.html': { file: 'assets/index.js', isEntry: true, imports: [UQR] },
    };
    expect(verificar(malo).problemas.join()).toContain('fragmento de entrada');
  });

  it('FR-014: lo que importa la entrada de forma estática cuenta como inicial, transitivamente', () => {
    const m: Manifiesto = {
      'index.html': { file: 'a.js', isEntry: true, imports: ['x'] },
      x: { file: 'x.js', imports: [UQR] },
      [UQR]: { file: 'u.js' },
    };
    expect([...fragmentoInicial(m)].sort()).toEqual(['index.html', UQR, 'x'].sort());
    expect(verificar(m).problemas.length).toBeGreaterThan(0);
  });

  it('FR-014: si uqr no está en el manifiesto, falla (no se puede afirmar que va aparte)', () => {
    expect(verificar({ 'index.html': { file: 'a.js', isEntry: true } }).problemas).not.toEqual([]);
  });

  it.skipIf(!existsSync(MANIFIESTO))(
    'SC-004: el build real deja uqr en su propio fragmento',
    () => {
      const real = JSON.parse(readFileSync(MANIFIESTO, 'utf8')) as Manifiesto;
      expect(verificar(real).problemas).toEqual([]);
    },
  );
});
