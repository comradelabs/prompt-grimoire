import { build } from '@farmfe/core';
import grimoire from 'prompt-grimoire/farm';

await build({
  plugins: [grimoire()],
  compilation: {
    external: ['^prompt-grimoire/runtime$'],
    input: { main: './src/main.ts' },
    output: { path: 'dist/farm', targetEnv: 'node' },
  },
});
