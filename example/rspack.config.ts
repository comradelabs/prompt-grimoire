import { rspack } from '@rspack/core';
import path from 'node:path';
import grimoire from 'prompt-grimoire/rspack';

rspack(
  {
    mode: 'development',
    target: 'node',
    entry: './src/main.ts',
    output: { path: path.resolve('dist'), filename: 'rspack.cjs' },
    plugins: [grimoire()],
  },
  (error, stats) => {
    if (error || stats?.hasErrors()) {
      console.error(error ?? stats?.toString({ all: false, errors: true }));
      process.exitCode = 1;
    }
  },
);
