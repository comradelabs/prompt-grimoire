import type { MockInstance } from 'vitest';

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { main } from '@/cli';

import {
  defineEmptyPromptEntryMock,
  definePromptDocumentMock,
  definePromptOptionsMock,
  doRunCli,
  doWriteConfigFile,
  doWriteFile,
  doWritePromptFile,
} from './mocks';

describe('Cli', () => {
  let errorSpy: MockInstance;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  describe('Main', () => {
    it('should generate YAML and Markdown prompts using default options while skipping .github', async ({ tmpDir }) => {
      await doWritePromptFile(tmpDir, 'greeting.prompt.yml');
      await doWriteFile(tmpDir, 'summary.prompt.md', '---\nname: Summary\n---\nHello');
      await doWriteFile(tmpDir, '.github/prompts/copilot.prompt.md', 'Copilot');

      await main(['generate'], tmpDir);

      expect(process.exitCode).toBeUndefined();
      expect(errorSpy).not.toHaveBeenCalled();

      const artifacts = await readdir(path.join(tmpDir, 'node_modules/.prompt-grimoire'));
      expect(artifacts.sort()).toEqual([
        'greeting.prompt.d.yml.ts',
        'greeting.prompt.yml.mjs',
        'summary.prompt.d.md.ts',
        'summary.prompt.md.mjs',
      ]);
    });

    it('should discover prompt-grimoire.config.mjs and resolve root and outDir relative to it', async ({ tmpDir }) => {
      await doWritePromptFile(tmpDir, 'app/custom.yml');
      await doWriteConfigFile(tmpDir, 'prompt-grimoire.config.mjs', definePromptOptionsMock());

      await main(['generate'], tmpDir);

      expect(process.exitCode).toBeUndefined();

      const artifacts = await readdir(path.join(tmpDir, 'app/compiled'));
      expect(artifacts.sort()).toEqual(['custom.d.yml.ts', 'custom.yml.mjs']);
    });

    it('should load an explicit --config file in a subdirectory and resolve paths relative to it', async ({
      tmpDir,
    }) => {
      await doWritePromptFile(tmpDir, 'configs/prompts/hello.yml');
      await doWriteConfigFile(
        tmpDir,
        'configs/grimoire.mjs',
        definePromptOptionsMock({ root: 'prompts', outDir: 'out' }),
      );

      await main(['generate', '--config', 'configs/grimoire.mjs'], tmpDir);

      expect(process.exitCode).toBeUndefined();

      const artifacts = await readdir(path.join(tmpDir, 'configs/prompts/out'));
      expect(artifacts.sort()).toEqual(['hello.d.yml.ts', 'hello.yml.mjs']);
    });

    it.for([
      ['missing command', []],
      ['unknown command', ['unknown']],
      ['extra positional argument', ['generate', 'extra']],
    ] as const)('should reject %s', async ([, args], { tmpDir }) => {
      await main([...args], tmpDir);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith('Usage: prompt-grimoire generate [--config path]');
    });

    it('should reject unknown CLI flags', async ({ tmpDir }) => {
      await main(['generate', '--invalid'], tmpDir);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringMatching(/Unknown option/));
    });

    it('should reject an empty --config value', async ({ tmpDir }) => {
      await main(['generate', '--config', ''], tmpDir);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith('Option --config requires a non-empty file path');
    });

    it('should fail when an explicit --config file does not exist', async ({ tmpDir }) => {
      await main(['generate', '--config', 'missing.mjs'], tmpDir);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('missing.mjs'));
    });

    it('should reject a config file without a default export', async ({ tmpDir }) => {
      await doWriteFile(tmpDir, 'no-default.mjs', 'export const config = {};\n');

      await main(['generate', '--config', 'no-default.mjs'], tmpDir);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('must have a default export'));
    });

    it.for([
      ['null default export', 'null.mjs', null],
      ['invalid option type', 'bad-type.mjs', { root: 123 }],
      ['unknown option key', 'unknown-key.mjs', { outdir: 'out' }],
    ] as const)('should reject a config file with %s', async ([, filename, options], { tmpDir }) => {
      await doWriteConfigFile(tmpDir, filename, options);

      await main(['generate', '--config', filename], tmpDir);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid config'));
    });
  });

  describe('Binary', () => {
    it('should execute generate via bin/prompt-grimoire.js and exit with 0', async ({ tmpDir }) => {
      await doWritePromptFile(tmpDir, 'app/custom.yml');
      await doWriteConfigFile(tmpDir, 'prompt-grimoire.config.mjs', definePromptOptionsMock());

      const result = doRunCli(['generate'], tmpDir);

      expect(result.status, result.stderr).toBe(0);
      expect((await readdir(path.join(tmpDir, 'app/compiled'))).sort()).toEqual(['custom.d.yml.ts', 'custom.yml.mjs']);
    });

    it('should print diagnostics to stderr and exit with 1 on invalid usage or missing config', ({ tmpDir }) => {
      const badArgs = doRunCli(['generate', '--unknown'], tmpDir);
      expect(badArgs.status).toBe(1);
      expect(badArgs.stderr).toMatch(/Unknown option/);

      const missingConfig = doRunCli(['generate', '--config', 'missing.mjs'], tmpDir);
      expect(missingConfig.status).toBe(1);
      expect(missingConfig.stderr).toContain('missing.mjs');
    });

    it('should print YAML compilation errors to stderr and exit with 1', async ({ tmpDir }) => {
      await doWritePromptFile(
        tmpDir,
        'broken.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ name: 'Broken', template: '{{missing}}' }) }),
      );

      const result = doRunCli(['generate'], tmpDir);

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Undeclared path: missing');
    });
  });
});
