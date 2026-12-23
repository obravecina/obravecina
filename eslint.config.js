import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import obravecina from './tools/eslint/sin-textos-fijos.js';

// Principio VI: ningún SDK de nube fuera de packages/adapters-*.
const sdkDeNube = {
  patterns: [
    {
      group: [
        '@aws-sdk/*',
        'aws-sdk',
        'aws-amplify',
        '@aws-amplify/*',
        '@aws-amplifygen3/*',
        '@google-cloud/*',
        'minio',
        // IA e identidad (001/research.md D-05 y D-10; T072).
        'ai',
        '@ai-sdk/*',
        'better-auth',
        'better-auth/*',
      ],
      message:
        'Los SDK de nube, de IA y de identidad solo se usan dentro de packages/adapters-* (constitución, VI).',
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dev-dist/**',
      '.amplify/**',
      '**/coverage/**',
      '.specify/**',
      '.claude/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      'no-restricted-imports': ['error', sdkDeNube],
    },
  },
  {
    files: ['packages/adapters-*/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['apps/web/src/simulacion/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...sdkDeNube.patterns,
            {
              group: [
                '**/cola/**',
                '**/opinion/**',
                '**/dispositivo/token*',
                '**/captura/Captura*',
                '**/envio*',
                '**/subida*',
              ],
              message: 'La simulación solo procesa fotos en memoria (012 D-172).',
            },
          ],
        },
      ],
    },
  },
  // Principio IX: ningún texto fijo en los componentes; todo pasa por el catálogo es/en.
  {
    files: ['apps/web/src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    plugins: { obravecina },
    rules: { 'obravecina/sin-textos-fijos': 'error' },
  },
);
