import tseslint from 'typescript-eslint'

// Pragmatic baseline: type-safety is already enforced by `tsc --strict` +
// noUnusedLocals; ESLint catches unused code and unsafe `any` casts that
// gradually creep back in. Legacy violations surface as warnings so CI
// stays green while the codebase is cleaned up incrementally.
export default tseslint.config(
  {
    ignores: ['dist/**', 'dist-electron/**', 'release/**', 'node_modules/**', 'build/**'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/ban-ts-comment': 'warn',
      'no-console': 'warn',
    },
  },
)
