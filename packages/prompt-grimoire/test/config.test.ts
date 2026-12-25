import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { DEFAULT_EXCLUDES, DEFAULT_INCLUDE, DEFAULT_OUT_DIR, loadConfig, resolveConfig } from '@/config';

import { definePromptOptionsMock, doWriteConfigFile, doWriteFile } from './mocks';

describe('Config', () => {
  describe('Resolve Config', () => {
    it.concurrent('should apply default root, outDir, include, and exclude values relative to base', ({ tmpDir }) => {
      const config = resolveConfig({}, tmpDir);

      expect(DEFAULT_INCLUDE).toBe('**/*.prompt.{yml,yaml,md}');
      expect(DEFAULT_EXCLUDES).toEqual(['**/node_modules', '**/.git', '**/.github']);
      expect(config).toEqual({
        root: tmpDir,
        outDir: path.join(tmpDir, DEFAULT_OUT_DIR),
        include: [DEFAULT_INCLUDE],
        exclude: [...DEFAULT_EXCLUDES, DEFAULT_OUT_DIR],
      });
    });

    it.concurrent('should normalize include patterns into an array without leading ./', ({ tmpDir }) => {
      const config = resolveConfig({ include: ['./src/**/*.yml', '././prompts/*.yaml'] }, tmpDir);
      expect(config.include).toEqual(['src/**/*.yml', 'prompts/*.yaml']);
    });

    it.concurrent('should omit outDir from exclude when outDir is outside root', ({ tmpDir }) => {
      const config = resolveConfig({ root: 'app', outDir: '../generated' }, tmpDir);

      expect(config.root).toBe(path.join(tmpDir, 'app'));
      expect(config.outDir).toBe(path.join(tmpDir, 'generated'));
      expect(config.exclude).toEqual([...DEFAULT_EXCLUDES]);
    });

    it.concurrent('should reject outDir that equals or contains root', ({ tmpDir }) => {
      expect(() => resolveConfig({ root: 'app', outDir: '.' }, tmpDir)).toThrow('outDir cannot contain root');
      expect(() => resolveConfig({ root: 'app', outDir: '..' }, tmpDir)).toThrow('outDir cannot contain root');
    });

    it.concurrent('should be idempotent when passed an already-resolved config', ({ tmpDir }) => {
      const resolved = resolveConfig(definePromptOptionsMock({ include: './*.yml' }), tmpDir);
      expect(resolveConfig(resolved, '/unrelated/base')).toEqual(resolved);
    });
  });

  describe('Load Config', () => {
    it.concurrent('should return default resolved config when no config file exists', async ({ tmpDir }) => {
      const config = await loadConfig(undefined, tmpDir);
      expect(config).toEqual(resolveConfig({}, tmpDir));
    });

    it.concurrent('should discover prompt-grimoire.config.mjs automatically and resolve paths relative to it', async ({
      tmpDir,
    }) => {
      await doWriteConfigFile(tmpDir, 'prompt-grimoire.config.mjs', definePromptOptionsMock({ outDir: 'out' }));

      const config = await loadConfig(undefined, tmpDir);

      expect(config.root).toBe(path.join(tmpDir, 'app'));
      expect(config.outDir).toBe(path.join(tmpDir, 'app/out'));
      expect(config.include).toEqual(['*.yml']);
    });

    it.concurrent('should load an explicit config path and resolve paths relative to that file', async ({ tmpDir }) => {
      await doWriteConfigFile(tmpDir, 'configs/custom.mjs', { root: 'prompts', outDir: 'compiled' });

      const config = await loadConfig('configs/custom.mjs', tmpDir);

      expect(config.root).toBe(path.join(tmpDir, 'configs/prompts'));
      expect(config.outDir).toBe(path.join(tmpDir, 'configs/prompts/compiled'));
    });

    it.concurrent('should reject empty config path, missing default export, and invalid option schemas', async ({
      tmpDir,
    }) => {
      await expect(loadConfig('', tmpDir)).rejects.toThrow('Option --config requires a non-empty file path');

      await doWriteFile(tmpDir, 'no-default.mjs', 'export const options = {};\n');
      await expect(loadConfig('no-default.mjs', tmpDir)).rejects.toThrow('must have a default export');

      await doWriteConfigFile(tmpDir, 'invalid.mjs', { root: 42 });
      await expect(loadConfig('invalid.mjs', tmpDir)).rejects.toThrow('Invalid config');
    });
  });
});
