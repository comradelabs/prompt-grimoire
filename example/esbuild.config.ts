import { build } from 'esbuild';
import grimoire from 'prompt-grimoire/esbuild';

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'esm',
  outfile: 'dist/esbuild.mjs',
  plugins: [grimoire()],
});
