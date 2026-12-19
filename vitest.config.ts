import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** Igual que el loader de texto de esbuild en el build del servidor: `import x from './a.html'`. */
const htmlComoTexto = {
  name: 'obravecina:html-como-texto',
  enforce: 'pre' as const,
  load(id: string) {
    if (!id.endsWith('.html')) return undefined;
    return `export default ${JSON.stringify(readFileSync(id, 'utf8'))};`;
  },
};

export default defineConfig({
  plugins: [htmlComoTexto],
  test: {
    include: ['{apps,server,packages,tests,tools}/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/e2e/**'],
    passWithNoTests: true,
  },
});
