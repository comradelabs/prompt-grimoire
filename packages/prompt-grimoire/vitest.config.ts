import path from 'node:path';
import grimoire from 'prompt-grimoire/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [grimoire()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      'prompt-grimoire/runtime': path.resolve(import.meta.dirname, 'src/runtime.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/global/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['**/*.d.ts'],
      reporter: ['text', 'html'],
    },
  },
});
