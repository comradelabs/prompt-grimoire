import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { generator } from '@/generator';

const VALID_PROMPT = `
entry:
  name: Greeting
  version: 1
  variables: {}
  template: hello
`;

describe('generator', () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'grimoire-generator-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  describe('options and path matching', () => {
    it('should match default .prompt.yml and .prompt.yaml globs across nested directories', () => {
      const { matches } = generator({ root });

      expect(matches(path.join(root, 'a.prompt.yml'))).toBe(true);
      expect(matches(path.join(root, 'nested/b.prompt.yaml'))).toBe(true);
      expect(matches(path.join(root, 'nested/plain.yml'))).toBe(false);
    });

    it('should match custom include globs, including patterns prefixed with ./', () => {
      const { matches } = generator({
        root,
        include: ['./src/**/*.yaml', '*.yml'],
        outDir: 'src/generated',
      });

      expect(matches(path.join(root, 'src/a/b.yaml'))).toBe(true);
      expect(matches(path.join(root, 'test.yml'))).toBe(true);
      expect(matches(path.join(root, 'src/test.yml'))).toBe(false);
    });

    it('should exclude files inside outDir, node_modules, and outside root', () => {
      const { matches } = generator({
        root,
        include: ['src/**/*.yaml', '*.yml'],
        outDir: 'src/generated',
      });

      expect(matches(path.join(root, 'src/generated/test.yaml'))).toBe(false);
      expect(matches(path.join(root, 'src/node_modules/test.yaml'))).toBe(false);
      expect(matches(path.join(root, '../test.yml'))).toBe(false);
    });

    it('should reject outDir configurations that equal or contain root', () => {
      expect(() => generator({ root, outDir: '.' })).toThrow('outDir cannot contain root');
      expect(() => generator({ root, outDir: '..' })).toThrow('outDir cannot contain root');
    });
  });

  describe('emit', () => {
    it('should skip rewriting unchanged artifacts to preserve timestamps', async () => {
      const { emit } = generator({ root });
      const file = path.join(root, 'a.prompt.yml');
      await writeFile(file, VALID_PROMPT);

      const { files } = await emit(file);
      const fixedTime = new Date('2000-01-01T00:00:00Z');

      for (const artifact of files) {
        await utimes(artifact, fixedTime, fixedTime);
      }

      await emit(file);

      for (const artifact of files) {
        const info = await stat(artifact);
        expect(info.mtimeMs).toBe(fixedTime.getTime());
      }
    });

    it('should keep the last valid artifacts intact when a subsequent edit fails compilation', async () => {
      const { emit } = generator({ root });
      const file = path.join(root, 'a.prompt.yml');
      await writeFile(file, VALID_PROMPT);

      const { files } = await emit(file);
      const fixedTime = new Date('2000-01-01T00:00:00Z');

      for (const artifact of files) {
        await utimes(artifact, fixedTime, fixedTime);
      }

      await writeFile(file, VALID_PROMPT.replace('hello', '"{{typo}}"'));

      await expect(emit(file)).rejects.toThrow('Undeclared path: typo');

      for (const artifact of files) {
        const info = await stat(artifact);
        expect(info.mtimeMs).toBe(fixedTime.getTime());
      }
    });

    it('should refuse to overwrite a manually maintained .mjs artifact', async () => {
      const file = path.join(root, 'a.prompt.yml');
      const manualOutput = path.join(root, 'out/a.prompt.yml.mjs');

      await mkdir(path.dirname(manualOutput), { recursive: true });
      await writeFile(file, VALID_PROMPT);
      await writeFile(manualOutput, '// manually authored');

      await expect(generator({ root, outDir: 'out' }).emit(file)).rejects.toThrow('Refusing to overwrite');
      expect(await readFile(manualOutput, 'utf8')).toBe('// manually authored');
    });

    it('should refuse to overwrite a manual .d.yml.ts file without partially modifying the sibling .mjs file', async () => {
      const file = path.join(root, 'a.prompt.yml');
      const output = path.join(root, 'out/a.prompt.yml.mjs');
      const declaration = path.join(root, 'out/a.prompt.d.yml.ts');

      await writeFile(file, VALID_PROMPT);
      await generator({ root, outDir: 'out' }).emit(file);
      const previousJs = await readFile(output, 'utf8');

      await writeFile(declaration, '// manually maintained declaration');
      await writeFile(file, VALID_PROMPT.replace('hello', 'updated'));

      await expect(generator({ root, outDir: 'out' }).emit(file)).rejects.toThrow('Refusing to overwrite');
      expect(await readFile(output, 'utf8')).toBe(previousJs);
      expect(await readFile(declaration, 'utf8')).toBe('// manually maintained declaration');
    });

    it('should reject emitting a file located outside root', async () => {
      const outsideFile = path.join(root, '../outside.prompt.yml');

      await expect(generator({ root }).emit(outsideFile)).rejects.toThrow('outside root');
    });

    it('should propagate non-ENOENT filesystem errors when inspecting existing artifacts', async () => {
      const file = path.join(root, 'a.prompt.yml');
      const conflictingDir = path.join(root, 'out/a.prompt.yml.mjs');

      await writeFile(file, VALID_PROMPT);
      await mkdir(conflictingDir, { recursive: true });

      await expect(generator({ root, outDir: 'out' }).emit(file)).rejects.toThrow(/EISDIR/);
    });
  });

  describe('generate', () => {
    it('should mirror directory layout and keep .yaml and .yml artifacts distinct', async () => {
      const nested = path.join(root, 'nested');
      await mkdir(nested);
      await writeFile(path.join(nested, 'a.prompt.yaml'), VALID_PROMPT);
      await writeFile(path.join(nested, 'a.prompt.yml'), VALID_PROMPT);
      await writeFile(path.join(nested, 'ignore.yml'), VALID_PROMPT);

      await generator({ root }).generate();

      const artifacts = await readdir(path.join(root, 'node_modules/.prompt-grimoire/nested'));
      expect(artifacts.sort()).toEqual([
        'a.prompt.d.yaml.ts',
        'a.prompt.d.yml.ts',
        'a.prompt.yaml.mjs',
        'a.prompt.yml.mjs',
      ]);
    });

    it('should support an outDir located outside root', async () => {
      const projectRoot = path.join(root, 'project');
      const externalOutDir = path.join(root, 'external-out');

      await mkdir(projectRoot);
      await writeFile(path.join(projectRoot, 'hello.prompt.yml'), VALID_PROMPT);

      await generator({ root: projectRoot, outDir: '../external-out' }).generate();

      const artifacts = await readdir(externalOutDir);
      expect(artifacts.sort()).toEqual(['hello.prompt.d.yml.ts', 'hello.prompt.yml.mjs']);
    });

    it('should remove only generated orphan files after a rename and preserve manual files and directories', async () => {
      const { generate } = generator({ root, outDir: 'out' });
      const oldFile = path.join(root, 'old.prompt.yml');
      const newFile = path.join(root, 'new.prompt.yml');

      await writeFile(oldFile, VALID_PROMPT);
      await generate();

      await writeFile(path.join(root, 'out/manual.ts'), '// mine');
      await mkdir(path.join(root, 'out/subdir.ts'));
      await rename(oldFile, newFile);

      await generate();

      const remaining = await readdir(path.join(root, 'out'));
      expect(remaining.sort()).toEqual(['manual.ts', 'new.prompt.d.yml.ts', 'new.prompt.yml.mjs', 'subdir.ts']);
    });

    it('should succeed cleanly when no prompts match and outDir does not exist yet', async () => {
      await expect(generator({ root, outDir: 'out' }).generate()).resolves.toBeUndefined();
    });
  });
});
