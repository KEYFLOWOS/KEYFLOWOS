import js from '@eslint/js';
import ts from 'typescript-eslint';
import globals from 'globals';

// P290a-2 (FG-SERVER-TESTS-UNTYPED, D-331):
// ESLint configuration covering all server unit, integration, e2e, and smoke
// test files, which eslint.config.mjs excludes from the production lint cap
// so test debt is tracked under its own CI warning cap with zero errors.
export default ts.config(
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-console': 'off',
    },
  },
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
);
