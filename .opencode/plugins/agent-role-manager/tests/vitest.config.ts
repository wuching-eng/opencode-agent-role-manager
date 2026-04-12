import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@src': path.resolve(__dirname, '../src')
    }
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.test.ts'],
    roots: [
      path.resolve(__dirname, './unit'),
      path.resolve(__dirname, './integration'),
      path.resolve(__dirname, './e2e'),
      path.resolve(__dirname, './opencode')
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'tests/',
        '**/*.d.ts'
      ]
    }
  }
});