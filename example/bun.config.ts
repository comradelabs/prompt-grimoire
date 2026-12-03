import { build } from 'bun';
import grimoire from 'prompt-grimoire/bun';

await build({
  entrypoints: ['./src/main.ts'],
  outdir: 'dist/bun',
  plugins: [grimoire()],
  target: 'bun',
  throw: true,
});
