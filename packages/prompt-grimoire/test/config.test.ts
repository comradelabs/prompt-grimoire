import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_EXCLUDES, DEFAULT_INCLUDE, DEFAULT_OUT_DIR, loadConfig, resolveConfig } from '@/config';

describe('config', () => {
  let cwd: string;

  beforeEach(async () => {
    cwd = await mkdtemp(path.join(tmpdir(), 'grimoire-config-'));
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  describe('resolveConfig', () => {
    it('should apply default root, outDir, include, and exclude values relative to base', () => {
      const config = resolveConfig({}, cwd);

      expect(config).toEqual({
        root: cwd,
        outDir: path.join(cwd, DEFAULT_OUT_DIR),
        include: [DEFAULT_INCLUDE],
        exclude: [...DEFAULT_EXCLUDES, DEFAULT_OUT_DIR],
      });
    });

    it('should normalize include patterns into an array without leading ./', () => {
      const config = resolveConfig({ include: ['./src/**/*.yml', '././prompts/*.yaml'] }, cwd);

      expect(config.include).toEqual(['src/**/*.yml', 'prompts/*.yaml']);
    });

    it('should omit outDir from exclude when outDir is outside root', () => {
      const config = resolveConfig({ root: 'app', outDir: '../generated' }, cwd);

      expect(config.root).toBe(path.join(cwd, 'app'));
      expect(config.outDir).toBe(path.join(cwd, 'generated'));
      expect(config.exclude).toEqual([...DEFAULT_EXCLUDES]);
    });

    it('should reject outDir that equals or contains root', () => {
      expect(() => resolveConfig({ root: 'app', outDir: '.' }, cwd)).toThrow('outDir cannot contain root');
      expect(() => resolveConfig({ root: 'app', outDir: '..' }, cwd)).toThrow('outDir cannot contain root');
    });

    it('should be idempotent when passed an already-resolved config', () => {
      const resolved = resolveConfig({ root: 'app', outDir: 'compiled', include: './*.yml' }, cwd);

      expect(resolveConfig(resolved, '/unrelated/base')).toEqual(resolved);
    });
  });

  describe('loadConfig', () => {
    it('should return default resolved config when no config file exists', async () => {
      const config = await loadConfig(undefined, cwd);

      expect(config).toEqual(resolveConfig({}, cwd));
    });

    it('should discover prompt-grimoire.config.mjs automatically and resolve paths relative to it', async () => {
      await writeFile(
        path.join(cwd, 'prompt-grimoire.config.mjs'),
        "export default { root: 'app', outDir: 'out', include: '*.yml' };\n",
      );

      const config = await loadConfig(undefined, cwd);

      expect(config.root).toBe(path.join(cwd, 'app'));
      expect(config.outDir).toBe(path.join(cwd, 'app/out'));
      expect(config.include).toEqual(['*.yml']);
    });

    it('should load an explicit config path and resolve paths relative to that file', async () => {
      await mkdir(path.join(cwd, 'configs'));
      await writeFile(
        path.join(cwd, 'configs/custom.mjs'),
        "export default { root: 'prompts', outDir: 'compiled' };\n",
      );

      const config = await loadConfig('configs/custom.mjs', cwd);

      expect(config.root).toBe(path.join(cwd, 'configs/prompts'));
      expect(config.outDir).toBe(path.join(cwd, 'configs/prompts/compiled'));
    });

    it('should reject empty config path, missing default export, and invalid option schemas', async () => {
      await expect(loadConfig('', cwd)).rejects.toThrow('Option --config requires a non-empty file path');

      await writeFile(path.join(cwd, 'no-default.mjs'), 'export const options = {};\n');
      await expect(loadConfig('no-default.mjs', cwd)).rejects.toThrow('must have a default export');

      await writeFile(path.join(cwd, 'invalid.mjs'), 'export default { root: 42 };\n');
      await expect(loadConfig('invalid.mjs', cwd)).rejects.toThrow('Invalid config');
    });
  });
});
