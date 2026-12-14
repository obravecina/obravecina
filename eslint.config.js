import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

// Principio VI: ningún SDK de nube fuera de packages/adapters-*.
const sdkDeNube = {
  patterns: [
    {
      group: ['@aws-sdk/*', 'aws-sdk', 'aws-amplify', '@aws-amplify/*', '@google-cloud/*', 'minio'],
      message: 'Los SDK de nube solo se usan dentro de packages/adapters-* (constitución, VI).',
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dev-dist/**',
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
);
