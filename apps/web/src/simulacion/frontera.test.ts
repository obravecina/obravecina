import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ESLint } from 'eslint';
import { it, expect } from 'vitest';

it('FR-007 FR-008 FR-011 SC-001 SC-003 sin persistencia, envío ni difuminado de desarrollo', () => {
  const archivos = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' }).filter(
    (a) => /\.tsx?$/.test(a) && !a.includes('.test.'),
  );
  expect(archivos.length).toBeGreaterThan(0);
  for (const a of archivos) {
    const fuente = readFileSync(join(import.meta.dirname, a), 'utf8');
    expect(fuente).not.toContain(['VITE', 'DIFUMINADO', 'FALSO'].join('_'));
    expect(fuente).not.toMatch(
      /['"][^'"]*\/(cola\/|opinion\/|dispositivo\/token|captura\/Captura|envio|subida)|indexedDB|getDirectory|geolocation/,
    );
  }
});
it('FR-007 FR-008 SC-001 ESLint bloquea cola, envío, opinión, identidad y SDK', async () => {
  const lint = new ESLint();
  for (const ruta of [
    '../cola/envio.js',
    '../cola/pendientes-difuminar.js',
    '../opinion/Opinion.js',
    '../dispositivo/token.js',
    '../captura/Captura.js',
    'ai',
    '../difuminado/Revision.js',
  ]) {
    const [r] = await lint.lintText("import '" + ruta + "';", {
      filePath: 'apps/web/src/simulacion/prueba.ts',
    });
    expect(
      r?.messages.some((m) => m.ruleId === 'no-restricted-imports'),
      ruta,
    ).toBe(!ruta.includes('Revision'));
  }
});
