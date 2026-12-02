import { build as esbuild } from 'esbuild';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { build as viteBuild } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import esbuildPlugin from '@/esbuild';
import { plugin } from '@/plugin';
import rolldownPlugin from '@/rolldown';
import vitePlugin from '@/vite';

const GREETING_PROMPT = `
greet:
  name: Greeting
  version: 1
  variables:
    who: string
  template: 'Hello, {{who}}!'
`;

const RUNTIME_ENTRY = fileURLToPath(new URL('../dist/runtime.js', import.meta.url));

describe('bundler plugins', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'grimoire-plugin-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  describe('vite plugin', () => {
    it('should compile prompt YAML modules and write artifacts during a Vite build', async () => {
      await mkdir(path.join(root, 'src'));
      await writeFile(path.join(root, 'src/greet.prompt.yml'), GREETING_PROMPT);
      await writeFile(
        path.join(root, 'src/entry.ts'),
        "import { greet } from './greet.prompt.yml';\nexport const run = (who: string) => greet.render({ who });\n",
      );

      await viteBuild({
        root,
        configFile: false,
        logLevel: 'silent',
        plugins: [vitePlugin({ outDir: 'generated' })],
        resolve: {
          alias: { 'prompt-grimoire/runtime': RUNTIME_ENTRY },
        },
        build: {
          outDir: 'dist',
          lib: {
            entry: path.join(root, 'src/entry.ts'),
            formats: ['es'],
            fileName: () => 'bundle.mjs',
          },
        },
      });

      const artifacts = await readdir(path.join(root, 'generated/src'));
      expect(artifacts.sort()).toEqual(['greet.prompt.d.yml.ts', 'greet.prompt.yml.mjs']);

      const built = (await import(pathToFileURL(path.join(root, 'dist/bundle.mjs')).href)) as {
        run: (who: string) => string;
      };
      expect(built.run('Vite')).toBe('Hello, Vite!');
    });
  });

  describe('esbuild plugin', () => {
    it('should compile prompt YAML modules and write artifacts during an esbuild build', async () => {
      await mkdir(path.join(root, 'src'));
      await writeFile(path.join(root, 'src/greet.prompt.yml'), GREETING_PROMPT);
      await writeFile(
        path.join(root, 'src/entry.ts'),
        "import { greet } from './greet.prompt.yml';\nexport const run = (who: string) => greet.render({ who });\n",
      );

      await esbuild({
        absWorkingDir: root,
        entryPoints: ['src/entry.ts'],
        bundle: true,
        format: 'esm',
        outfile: 'dist/bundle.mjs',
        plugins: [
          esbuildPlugin({ outDir: 'generated' }),
          {
            name: 'resolve-runtime',
            setup(build) {
              build.onResolve({ filter: /^prompt-grimoire\/runtime$/ }, () => ({
                path: RUNTIME_ENTRY,
              }));
            },
          },
        ],
      });

      const artifacts = await readdir(path.join(root, 'generated/src'));
      expect(artifacts.sort()).toEqual(['greet.prompt.d.yml.ts', 'greet.prompt.yml.mjs']);

      const built = (await import(pathToFileURL(path.join(root, 'dist/bundle.mjs')).href)) as {
        run: (who: string) => string;
      };
      expect(built.run('esbuild')).toBe('Hello, esbuild!');
    });
  });

  describe('rolldown plugin', () => {
    it('should compile prompt YAML modules and write artifacts during a Rolldown build', async () => {
      await mkdir(path.join(root, 'src'));
      await writeFile(path.join(root, 'src/greet.prompt.yml'), GREETING_PROMPT);
      await writeFile(
        path.join(root, 'src/entry.ts'),
        "import { greet } from './greet.prompt.yml';\nexport const run = (who: string) => greet.render({ who });\n",
      );

      const bundle = await rolldown({
        cwd: root,
        input: 'src/entry.ts',
        resolve: {
          alias: {
            'prompt-grimoire/runtime': RUNTIME_ENTRY,
          },
        },
        plugins: [rolldownPlugin({ outDir: 'generated' })],
      });

      try {
        await bundle.write({
          file: path.join(root, 'dist/bundle.mjs'),
          format: 'es',
        });
      } finally {
        await bundle.close();
      }

      const artifacts = await readdir(path.join(root, 'generated/src'));
      expect(artifacts.sort()).toEqual(['greet.prompt.d.yml.ts', 'greet.prompt.yml.mjs']);

      const built = (await import(pathToFileURL(path.join(root, 'dist/bundle.mjs')).href)) as {
        run: (who: string) => string;
      };
      expect(built.run('Rolldown')).toBe('Hello, Rolldown!');
    });
  });

  describe('unplugin hooks', () => {
    it('should match prompt files via loadInclude, skip non-matching files, and register watch files on load', async () => {
      const promptFile = path.join(root, 'greet.prompt.yml');
      const unrelatedFile = path.join(root, 'notes.txt');
      await writeFile(promptFile, GREETING_PROMPT);
      await writeFile(unrelatedFile, 'plain text');

      const hooks = plugin.raw({ root, outDir: 'generated' }, { framework: 'rollup' });
      const instance = Array.isArray(hooks) ? hooks[0] : hooks;
      const addWatchFile = vi.fn();

      expect(instance.loadInclude?.(promptFile)).toBe(true);
      expect(instance.loadInclude?.(unrelatedFile)).toBe(false);

      const load = instance.load as (this: { addWatchFile: (id: string) => void }, id: string) => Promise<unknown>;

      expect(await load.call({ addWatchFile }, unrelatedFile)).toBeUndefined();
      expect(addWatchFile).not.toHaveBeenCalled();

      const code = await load.call({ addWatchFile }, promptFile);
      expect(addWatchFile).toHaveBeenCalledWith(promptFile);
      expect(code).toContain("import { createTemplate } from 'prompt-grimoire/runtime';");
    });
  });
});
