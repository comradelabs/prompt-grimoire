import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { main } from '@/cli';

const SIMPLE_PROMPT = `
hello:
  version: 1
  name: Hello
  variables: {}
  template: Hi
`;

describe('cli', () => {
  const cliBin = fileURLToPath(new URL('../bin/prompt-grimoire.js', import.meta.url));
  let cwd: string;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    cwd = await mkdtemp(path.join(tmpdir(), 'grimoire-cli-'));
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
    await rm(cwd, { force: true, recursive: true });
  });

  describe('main (in-process)', () => {
    it('should generate prompts using default options when no config file is present', async () => {
      await writeFile(path.join(cwd, 'greeting.prompt.yml'), SIMPLE_PROMPT);

      await main(['generate'], cwd);

      expect(process.exitCode).toBeUndefined();
      expect(errorSpy).not.toHaveBeenCalled();

      const artifacts = await readdir(path.join(cwd, 'node_modules/.prompt-grimoire'));
      expect(artifacts.sort()).toEqual(['greeting.prompt.d.yml.ts', 'greeting.prompt.yml.mjs']);
    });

    it('should discover prompt-grimoire.config.mjs and resolve root and outDir relative to it', async () => {
      await mkdir(path.join(cwd, 'app'));
      await writeFile(path.join(cwd, 'app/custom.yml'), SIMPLE_PROMPT);
      await writeFile(
        path.join(cwd, 'prompt-grimoire.config.mjs'),
        "export default { root: 'app', include: '*.yml', outDir: 'compiled' };\n",
      );

      await main(['generate'], cwd);

      expect(process.exitCode).toBeUndefined();

      const artifacts = await readdir(path.join(cwd, 'app/compiled'));
      expect(artifacts.sort()).toEqual(['custom.d.yml.ts', 'custom.yml.mjs']);
    });

    it('should load an explicit --config file in a subdirectory and resolve paths relative to it', async () => {
      await mkdir(path.join(cwd, 'configs/prompts'), { recursive: true });
      await writeFile(path.join(cwd, 'configs/prompts/hello.yml'), SIMPLE_PROMPT);
      await writeFile(
        path.join(cwd, 'configs/grimoire.mjs'),
        "export default { root: 'prompts', include: '*.yml', outDir: 'out' };\n",
      );

      await main(['generate', '--config', 'configs/grimoire.mjs'], cwd);

      expect(process.exitCode).toBeUndefined();

      const artifacts = await readdir(path.join(cwd, 'configs/prompts/out'));
      expect(artifacts.sort()).toEqual(['hello.d.yml.ts', 'hello.yml.mjs']);
    });

    it('should reject missing, unknown, or extra positional arguments', async () => {
      for (const args of [[], ['unknown'], ['generate', 'extra']]) {
        process.exitCode = undefined;
        errorSpy.mockClear();

        await main(args, cwd);

        expect(process.exitCode).toBe(1);
        expect(errorSpy).toHaveBeenCalledWith('Usage: prompt-grimoire generate [--config path]');
      }
    });

    it('should reject unknown CLI flags', async () => {
      await main(['generate', '--invalid'], cwd);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringMatching(/Unknown option/));
    });

    it('should reject an empty --config value', async () => {
      await main(['generate', '--config', ''], cwd);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith('Option --config requires a non-empty file path');
    });

    it('should fail when an explicit --config file does not exist', async () => {
      await main(['generate', '--config', 'missing.mjs'], cwd);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('missing.mjs'));
    });

    it('should reject a config file without a default export', async () => {
      await writeFile(path.join(cwd, 'no-default.mjs'), 'export const config = {};\n');

      await main(['generate', '--config', 'no-default.mjs'], cwd);

      expect(process.exitCode).toBe(1);
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('must have a default export'));
    });

    it('should reject a config file with invalid option values or unknown keys', async () => {
      await writeFile(path.join(cwd, 'null.mjs'), 'export default null;\n');
      await writeFile(path.join(cwd, 'bad-type.mjs'), 'export default { root: 123 };\n');
      await writeFile(path.join(cwd, 'unknown-key.mjs'), "export default { outdir: 'out' };\n");

      for (const file of ['null.mjs', 'bad-type.mjs', 'unknown-key.mjs']) {
        process.exitCode = undefined;
        errorSpy.mockClear();

        await main(['generate', '--config', file], cwd);

        expect(process.exitCode).toBe(1);
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid config'));
      }
    });
  });

  describe('CLI binary (subprocess)', () => {
    it('should execute generate via bin/prompt-grimoire.js and exit with 0', async () => {
      await mkdir(path.join(cwd, 'app'));
      await writeFile(path.join(cwd, 'app/custom.yml'), SIMPLE_PROMPT);
      await writeFile(
        path.join(cwd, 'prompt-grimoire.config.mjs'),
        "export default { root: 'app', include: '*.yml', outDir: 'compiled' };\n",
      );

      const result = spawnSync(process.execPath, [cliBin, 'generate'], { cwd, encoding: 'utf8' });

      expect(result.status, result.stderr).toBe(0);
      expect((await readdir(path.join(cwd, 'app/compiled'))).sort()).toEqual(['custom.d.yml.ts', 'custom.yml.mjs']);
    });

    it('should print diagnostics to stderr and exit with 1 on invalid usage or missing config', () => {
      const badArgs = spawnSync(process.execPath, [cliBin, 'generate', '--unknown'], { cwd, encoding: 'utf8' });
      expect(badArgs.status).toBe(1);
      expect(badArgs.stderr).toMatch(/Unknown option/);

      const missingConfig = spawnSync(process.execPath, [cliBin, 'generate', '--config', 'missing.mjs'], {
        cwd,
        encoding: 'utf8',
      });
      expect(missingConfig.status).toBe(1);
      expect(missingConfig.stderr).toContain('missing.mjs');
    });

    it('should print YAML compilation errors to stderr and exit with 1', async () => {
      const brokenPrompt = `
entry:
  version: 1
  name: Broken
  variables: {}
  template: '{{missing}}'
`;
      await writeFile(path.join(cwd, 'broken.prompt.yml'), brokenPrompt);

      const result = spawnSync(process.execPath, [cliBin, 'generate'], { cwd, encoding: 'utf8' });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Undeclared path: missing');
    });
  });
});
