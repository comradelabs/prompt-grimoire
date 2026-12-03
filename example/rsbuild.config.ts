import { createRsbuild } from '@rsbuild/core';
import grimoire from 'prompt-grimoire/rsbuild';

const rsbuild = await createRsbuild({
  rsbuildConfig: {
    plugins: [grimoire()],
    source: { entry: { main: './src/main.ts' } },
    output: { target: 'node', distPath: { root: 'dist/rsbuild' } },
  },
});
await rsbuild.build();
