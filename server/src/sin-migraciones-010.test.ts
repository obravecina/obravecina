import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** 010 FR-020: la experiencia de UI no agrega migraciones respecto de `main`. */

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function enMain(): string[] | undefined {
  try {
    const salida = execFileSync('git', ['ls-tree', '--name-only', 'main', 'migrations/'], {
      cwd: RAIZ,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return salida
      .split('\n')
      .filter(Boolean)
      .map((f) => f.replace(/^migrations\//, ''));
  } catch {
    return undefined;
  }
}

describe('FR-020 sin migraciones nuevas', () => {
  it('migrations/ no tiene archivos que no estén en main', (ctx) => {
    const base = enMain();
    if (!base) return ctx.skip();
    const locales = readdirSync(resolve(RAIZ, 'migrations')).filter((f) => f.endsWith('.sql'));
    expect(locales.filter((f) => !base.includes(f))).toEqual([]);
  });
});
