import { build as esbuild } from 'esbuild';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import esbuildPlugin from 'prompt-grimoire/esbuild';
import rolldownPlugin from 'prompt-grimoire/rolldown';
import vitePlugin from 'prompt-grimoire/vite';
import { rolldown } from 'rolldown';
import { build as viteBuild } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { plugin } from '@/plugin';

import { definePromptEntryMock, doImportModule, doWriteFile, doWritePromptFile, RUNTIME_ENTRY } from './mocks';

const ENTRY_SOURCE =
  "import { greet } from './greet.prompt.yml';\nexport const run = (who: string) => greet.render({ who });\n";

describe('Plugin', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should ship the renderer as browser-compatible ESM with only handlebars/runtime.js and zod/mini external', async () => {
    const result = await esbuild({
      entryPoints: [RUNTIME_ENTRY],
      platform: 'browser',
      format: 'esm',
      bundle: true,
      packages: 'external',
      metafile: true,
      write: false,
    });
    const imports = Object.values(result.metafile.outputs).flatMap((output) => output.imports);

    expect(imports.map(({ path: specifier }) => specifier)).toEqual(['handlebars/runtime.js', 'zod/mini']);
  });

  it('should compile prompt YAML modules and write artifacts during a Vite build', async ({ tmpDir }) => {
    await doWritePromptFile(tmpDir, 'src/greet.prompt.yml', {
      greet: definePromptEntryMock({ name: 'Greeting', variables: { who: 'string' }, template: 'Hello, {{who}}!' }),
    });
    await doWriteFile(tmpDir, 'src/entry.ts', ENTRY_SOURCE);

    await viteBuild({
      root: tmpDir,
      configFile: false,
      logLevel: 'silent',
      plugins: [vitePlugin({ outDir: 'generated' })],
      resolve: { alias: { 'prompt-grimoire/runtime': RUNTIME_ENTRY } },
      build: {
        outDir: 'dist',
        lib: { entry: path.join(tmpDir, 'src/entry.ts'), formats: ['es'], fileName: () => 'bundle.mjs' },
      },
    });

    const artifacts = await readdir(path.join(tmpDir, 'generated/src'));
    expect(artifacts.sort()).toEqual(['greet.prompt.d.yml.ts', 'greet.prompt.yml.mjs']);

    const built = await doImportModule<{ run: (who: string) => string }>(path.join(tmpDir, 'dist/bundle.mjs'));
    expect(built.run('Vite')).toBe('Hello, Vite!');
  });

  it('should compile prompt YAML modules and write artifacts during an esbuild build', async ({ tmpDir }) => {
    await doWritePromptFile(tmpDir, 'src/greet.prompt.yml', {
      greet: definePromptEntryMock({ name: 'Greeting', variables: { who: 'string' }, template: 'Hello, {{who}}!' }),
    });

    await doWriteFile(tmpDir, 'src/entry.ts', ENTRY_SOURCE);

    await esbuild({
      absWorkingDir: tmpDir,
      entryPoints: ['src/entry.ts'],
      bundle: true,
      format: 'esm',
      outfile: 'dist/bundle.mjs',
      plugins: [
        esbuildPlugin({ outDir: 'generated' }),
        {
          name: 'resolve-runtime',
          setup(build) {
            build.onResolve({ filter: /^prompt-grimoire\/runtime$/ }, () => ({ path: RUNTIME_ENTRY }));
          },
        },
      ],
    });

    const artifacts = await readdir(path.join(tmpDir, 'generated/src'));
    expect(artifacts.sort()).toEqual(['greet.prompt.d.yml.ts', 'greet.prompt.yml.mjs']);

    const built = await doImportModule<{ run: (who: string) => string }>(path.join(tmpDir, 'dist/bundle.mjs'));
    expect(built.run('esbuild')).toBe('Hello, esbuild!');
  });

  it('should compile prompt YAML modules and write artifacts during a Rolldown build', async ({ tmpDir }) => {
    await doWritePromptFile(tmpDir, 'src/greet.prompt.yml', {
      greet: definePromptEntryMock({ name: 'Greeting', variables: { who: 'string' }, template: 'Hello, {{who}}!' }),
    });

    await doWriteFile(tmpDir, 'src/entry.ts', ENTRY_SOURCE);

    const bundle = await rolldown({
      cwd: tmpDir,
      input: 'src/entry.ts',
      resolve: { alias: { 'prompt-grimoire/runtime': RUNTIME_ENTRY } },
      plugins: [rolldownPlugin({ outDir: 'generated' })],
    });

    try {
      await bundle.write({ file: path.join(tmpDir, 'dist/bundle.mjs'), format: 'es' });
    } finally {
      await bundle.close();
    }

    const artifacts = await readdir(path.join(tmpDir, 'generated/src'));
    expect(artifacts.sort()).toEqual(['greet.prompt.d.yml.ts', 'greet.prompt.yml.mjs']);

    const built = await doImportModule<{ run: (who: string) => string }>(path.join(tmpDir, 'dist/bundle.mjs'));
    expect(built.run('Rolldown')).toBe('Hello, Rolldown!');
  });

  it('should compile Markdown prompt modules and write artifacts during a Vite build', async ({ tmpDir }) => {
    await doWriteFile(
      tmpDir,
      'src/greet.prompt.md',
      ['---', 'name: Greeting', 'variables:', '  who: string', '---', 'Hello, {{who}}!'].join('\n'),
    );
    await doWriteFile(
      tmpDir,
      'src/entry.ts',
      "import greet from './greet.prompt.md';\nexport const run = (who: string) => greet.render({ who });\n",
    );

    await viteBuild({
      root: tmpDir,
      configFile: false,
      logLevel: 'silent',
      plugins: [vitePlugin({ outDir: 'generated' })],
      resolve: { alias: { 'prompt-grimoire/runtime': RUNTIME_ENTRY } },
      build: {
        outDir: 'dist',
        lib: { entry: path.join(tmpDir, 'src/entry.ts'), formats: ['es'], fileName: () => 'bundle.mjs' },
      },
    });

    const artifacts = await readdir(path.join(tmpDir, 'generated/src'));
    expect(artifacts.sort()).toEqual(['greet.prompt.d.md.ts', 'greet.prompt.md.mjs']);

    const built = await doImportModule<{ run: (who: string) => string }>(path.join(tmpDir, 'dist/bundle.mjs'));
    expect(built.run('Markdown')).toBe('Hello, Markdown!');
  });

  it('should match prompt files via loadInclude, skip non-matching and .github files, and register watch files on load', async ({
    tmpDir,
  }) => {
    const promptFile = await doWritePromptFile(tmpDir, 'greet.prompt.yml', {
      greet: definePromptEntryMock({ name: 'Greeting', variables: { who: 'string' }, template: 'Hello, {{who}}!' }),
    });
    const markdownFile = await doWriteFile(tmpDir, 'guide.prompt.md', 'Hello');
    const githubPrompt = await doWriteFile(tmpDir, '.github/prompts/copilot.prompt.md', 'Copilot');
    const unrelatedFile = await doWriteFile(tmpDir, 'notes.txt', 'plain text');

    const hooks = plugin.raw({ root: tmpDir, outDir: 'generated' }, { framework: 'rollup', versions: {} });
    const instance = Array.isArray(hooks) ? hooks[0] : hooks;
    const addWatchFile = vi.fn();

    expect(instance.loadInclude?.(promptFile)).toBe(true);
    expect(instance.loadInclude?.(markdownFile)).toBe(true);
    expect(instance.loadInclude?.(githubPrompt)).toBe(false);
    expect(instance.loadInclude?.(unrelatedFile)).toBe(false);

    const load = instance.load as (this: { addWatchFile: (id: string) => void }, id: string) => Promise<unknown>;

    expect(await load.call({ addWatchFile }, unrelatedFile)).toBeUndefined();
    expect(addWatchFile).not.toHaveBeenCalled();

    const code = await load.call({ addWatchFile }, promptFile);
    expect(addWatchFile).toHaveBeenCalledWith(promptFile);
    expect(code).toContain("import { createTemplate } from 'prompt-grimoire/runtime';");
  });
});
