import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/{generator,runtime,vite,esbuild,rolldown,cli,compiler}.ts'],
  format: 'esm',
  fixedExtension: false,
  platform: 'node',
  tsconfig: 'tsconfig.app.json',
  deps: { neverBundle: ['vite', 'esbuild', 'rolldown', 'handlebars', 'unplugin', 'zod', 'yaml'] },
  dts: true,
});
