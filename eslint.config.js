import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      '.wrangler/**',
      'dist/**',
      'coverage/**',
      'blueprint/**',
      'design-system/**',
      '.agents/**',
      '.claude/**',
      'skills/**',
      'skills-lock.json',
      'package-lock.json',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.cjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-empty': 'off',
    },
  },
  {
    files: ['agent-app/**/*.js'],
    languageOptions: {
      globals: {
        ...globals.browser,
        self: 'readonly',
      },
    },
    rules: {
      'no-useless-assignment': 'off',
    },
  },
  {
    files: ['src/**/*.ts', 'test/**/*.ts', 'paygate-worker/**/*.ts', 'vitest.config.ts'],
    languageOptions: {
      globals: {
        ...globals.worker,
        ...globals.node,
      },
    },
    rules: {
      'no-undef': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
);
