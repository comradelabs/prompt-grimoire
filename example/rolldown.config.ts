import grimoire from 'prompt-grimoire/rolldown';
import { defineConfig } from 'rolldown';

export default defineConfig({
  input: 'src/main.ts',
  output: {
    file: 'dist/rolldown.mjs',
    format: 'es',
  },
  plugins: [grimoire()],
});
