import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * ADR 0004: scripts/desplegar-preview.sh compila en local y despliega con --prebuilt. Tiene que
 * compilar igual que deploy.build de amplify.jsonc y desplegar solo a preview (principio XII).
 */
const raiz = new URL('../../', import.meta.url);
const script = readFileSync(new URL('scripts/desplegar-preview.sh', raiz), 'utf8');

function configAmplify(): { deploy: { install: string; build: string } } {
  const texto = readFileSync(new URL('amplify.jsonc', raiz), 'utf8');
  // Quita los comentarios de línea; amplify.jsonc no tiene "//" dentro de sus cadenas.
  const sinComentarios = texto.replace(/^\s*\/\/.*$/gm, '');
  return JSON.parse(sinComentarios) as { deploy: { install: string; build: string } };
}

describe('scripts/desplegar-preview.sh (ADR 0004)', () => {
  const lineas = script.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));

  it('compila con el mismo comando que deploy.build de amplify.jsonc', () => {
    expect(lineas).toContain(configAmplify().deploy.build);
  });

  it('no corre pnpm build aparte: el adaptador ya lo corre', () => {
    expect(configAmplify().deploy.build).not.toMatch(/pnpm build|pnpm run build/);
    expect(lineas.some((l) => /^pnpm (run )?build\b/.test(l.trim()))).toBe(false);
  });

  it('instala con el lockfile congelado', () => {
    expect(lineas).toContain('pnpm install --frozen-lockfile');
  });

  it('despliega solo a preview, con --prebuilt y el perfil obravecina', () => {
    expect(script).toMatch(/^ENTORNO="preview"$/m);
    expect(script).toMatch(/^PERFIL="obravecina"$/m);
    const despliegues = lineas.filter((l) => l.includes('amplifygen3 deploy'));
    expect(despliegues).toEqual([
      'aws amplifygen3 deploy -e "$ENTORNO" --prebuilt --profile "$PERFIL"',
    ]);
    expect(script).not.toMatch(/production|--allow-destroy|--yes/);
  });

  it('es ejecutable', () => {
    expect(statSync(new URL('scripts/desplegar-preview.sh', raiz)).mode & 0o111).not.toBe(0);
  });
});
