import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/target/**', '**/.expo/**', '**/gen/**', 'test-results/**', '.test-data/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['apps/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      // Metro requires literal require() calls for bundled font/image assets.
      '@typescript-eslint/no-require-imports': ['error', { allow: ['\\.(otf|ttf|png|jpg)$'] }],
    },
  },
);
