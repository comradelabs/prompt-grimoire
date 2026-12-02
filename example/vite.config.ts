import grimoire from 'prompt-grimoire/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [grimoire()],
  build: {
    lib: {
      entry: 'src/main.ts',
      formats: ['es'],
      fileName: () => 'vite.mjs',
    },
  },
});
