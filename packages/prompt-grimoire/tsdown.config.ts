import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig } from 'tsdown';

const ADAPTERS = ['vite', 'esbuild', 'rolldown', 'rollup', 'webpack', 'rspack', 'rsbuild', 'farm', 'bun'] as const;

export default defineConfig({
  entry: ['src/{generator,runtime,plugin,cli}.ts'],
  outputOptions: { chunkFileNames: 'chunks/[name]-[hash].js' },
  format: 'esm',
  fixedExtension: false,
  platform: 'node',
  tsconfig: 'tsconfig.app.json',
  treeshake: true,
  deps: {
    neverBundle: [
      'vite',
      'esbuild',
      'rolldown',
      'rollup',
      'webpack',
      '@rspack/core',
      '@rsbuild/core',
      '@farmfe/core',
      'bun',
      'handlebars',
      'unplugin',
      'zod',
      'yaml',
    ],
  },
  dts: true,
  hooks: {
    async 'build:done'({ options }) {
      for (const adapter of ADAPTERS) {
        const entry = path.join(options.outDir, adapter);
        await writeFile(`${entry}.js`, `import { plugin } from './plugin.js';\nexport default plugin.${adapter};\n`);
        await writeFile(
          `${entry}.d.ts`,
          `import type { plugin } from './plugin.js';\ndeclare const adapter: typeof plugin.${adapter};\nexport default adapter;\n`,
        );
      }
    },
  },
});
