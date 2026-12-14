import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['{apps,server,packages,tests}/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/e2e/**'],
    passWithNoTests: true,
  },
});
