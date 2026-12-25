import { mkdir, readdir, readFile, rename, stat, utimes } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { generator } from '@/generator';

import { defineEmptyPromptEntryMock, definePromptDocumentMock, doWriteFile, doWritePromptFile } from './mocks';

describe('generator', () => {
  describe('Options And Path Matching', () => {
    it.concurrent('should match default .prompt.yml, .prompt.yaml, and .prompt.md globs across nested directories', ({
      tmpDir,
    }) => {
      const { matches } = generator({ root: tmpDir });

      expect(matches(path.join(tmpDir, 'a.prompt.yml'))).toBe(true);
      expect(matches(path.join(tmpDir, 'nested/b.prompt.yaml'))).toBe(true);
      expect(matches(path.join(tmpDir, 'nested/c.prompt.md'))).toBe(true);
      expect(matches(path.join(tmpDir, 'nested/plain.yml'))).toBe(false);
      expect(matches(path.join(tmpDir, 'nested/README.md'))).toBe(false);
    });

    it.concurrent('should match custom include globs, including patterns prefixed with ./', ({ tmpDir }) => {
      const { matches } = generator({ root: tmpDir, include: ['./src/**/*.yaml', '*.yml'], outDir: 'src/generated' });

      expect(matches(path.join(tmpDir, 'src/a/b.yaml'))).toBe(true);
      expect(matches(path.join(tmpDir, 'test.yml'))).toBe(true);
      expect(matches(path.join(tmpDir, 'src/test.yml'))).toBe(false);
    });

    it.concurrent('should exclude files inside outDir, node_modules, .git, .github, and outside root', ({ tmpDir }) => {
      const { matches } = generator({ root: tmpDir, outDir: 'src/generated' });

      expect(matches(path.join(tmpDir, 'src/generated/test.prompt.yml'))).toBe(false);
      expect(matches(path.join(tmpDir, 'src/node_modules/test.prompt.yml'))).toBe(false);
      expect(matches(path.join(tmpDir, '.git/hooks/test.prompt.md'))).toBe(false);
      expect(matches(path.join(tmpDir, '.github/prompts/copilot.prompt.md'))).toBe(false);
      expect(matches(path.join(tmpDir, 'packages/app/.github/prompts/copilot.prompt.md'))).toBe(false);
      expect(matches(path.join(tmpDir, 'my.github.prompt.md'))).toBe(true);
      expect(matches(path.join(tmpDir, 'foo.github/test.prompt.md'))).toBe(true);
      expect(matches(path.join(tmpDir, '../test.prompt.yml'))).toBe(false);
    });

    it.concurrent('should reject outDir configurations that equal or contain root', ({ tmpDir }) => {
      expect(() => generator({ root: tmpDir, outDir: '.' })).toThrow('outDir cannot contain root');
      expect(() => generator({ root: tmpDir, outDir: '..' })).toThrow('outDir cannot contain root');
    });
  });

  describe('Emit', () => {
    it.concurrent('should skip rewriting unchanged artifacts to preserve timestamps', async ({ tmpDir }) => {
      const { emit } = generator({ root: tmpDir });
      const file = await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );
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

    it.concurrent('should keep the last valid artifacts intact when a subsequent edit fails compilation', async ({
      tmpDir,
    }) => {
      const { emit } = generator({ root: tmpDir });
      const file = await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );
      const { files } = await emit(file);
      const fixedTime = new Date('2000-01-01T00:00:00Z');

      for (const artifact of files) {
        await utimes(artifact, fixedTime, fixedTime);
      }

      await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: '{{typo}}' }) }),
      );

      await expect(emit(file)).rejects.toThrow('Undeclared path: typo');

      for (const artifact of files) {
        const info = await stat(artifact);
        expect(info.mtimeMs).toBe(fixedTime.getTime());
      }
    });

    it.concurrent('should refuse to overwrite a manually maintained .mjs artifact', async ({ tmpDir }) => {
      const file = await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );

      const manualOutput = await doWriteFile(tmpDir, 'out/a.prompt.yml.mjs', '// manually authored');

      await expect(generator({ root: tmpDir, outDir: 'out' }).emit(file)).rejects.toThrow('Refusing to overwrite');
      expect(await readFile(manualOutput, 'utf8')).toBe('// manually authored');
    });

    it.concurrent('should refuse to overwrite a manual .d.yml.ts file without partially modifying the sibling .mjs file', async ({
      tmpDir,
    }) => {
      const file = await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );

      await generator({ root: tmpDir, outDir: 'out' }).emit(file);
      const output = path.join(tmpDir, 'out/a.prompt.yml.mjs');
      const previousJs = await readFile(output, 'utf8');

      const declaration = await doWriteFile(tmpDir, 'out/a.prompt.d.yml.ts', '// manually maintained declaration');

      await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'updated' }) }),
      );

      await expect(generator({ root: tmpDir, outDir: 'out' }).emit(file)).rejects.toThrow('Refusing to overwrite');
      expect(await readFile(output, 'utf8')).toBe(previousJs);
      expect(await readFile(declaration, 'utf8')).toBe('// manually maintained declaration');
    });

    it.concurrent('should reject emitting a file located outside root', async ({ tmpDir }) => {
      const outsideFile = path.join(tmpDir, '../outside.prompt.yml');
      await expect(generator({ root: tmpDir }).emit(outsideFile)).rejects.toThrow('outside root');
    });

    it.concurrent('should propagate non-ENOENT filesystem errors when inspecting existing artifacts', async ({
      tmpDir,
    }) => {
      const file = await doWritePromptFile(
        tmpDir,
        'a.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );

      await mkdir(path.join(tmpDir, 'out/a.prompt.yml.mjs'), { recursive: true });
      await expect(generator({ root: tmpDir, outDir: 'out' }).emit(file)).rejects.toThrow(/EISDIR/);
    });
  });

  describe('Generate', () => {
    it.concurrent('should mirror directory layout for .yaml, .yml, and .md prompts while excluding .github', async ({
      tmpDir,
    }) => {
      const doc = definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) });
      await doWritePromptFile(tmpDir, 'nested/a.prompt.yaml', doc);
      await doWritePromptFile(tmpDir, 'nested/a.prompt.yml', doc);
      await doWriteFile(tmpDir, 'nested/a.prompt.md', '---\nname: Markdown\n---\nHello');
      await doWritePromptFile(tmpDir, 'nested/ignore.yml', doc);
      await doWriteFile(tmpDir, 'nested/README.md', '# Ignored');
      await doWriteFile(tmpDir, '.github/prompts/copilot.prompt.md', 'Copilot prompt');

      await generator({ root: tmpDir }).generate();

      const outRoot = await readdir(path.join(tmpDir, 'node_modules/.prompt-grimoire'));
      expect(outRoot).toEqual(['nested']);

      const artifacts = await readdir(path.join(tmpDir, 'node_modules/.prompt-grimoire/nested'));
      expect(artifacts.sort()).toEqual([
        'a.prompt.d.md.ts',
        'a.prompt.d.yaml.ts',
        'a.prompt.d.yml.ts',
        'a.prompt.md.mjs',
        'a.prompt.yaml.mjs',
        'a.prompt.yml.mjs',
      ]);
    });

    it.concurrent('should support an outDir located outside root', async ({ tmpDir }) => {
      const projectRoot = path.join(tmpDir, 'project');
      await doWritePromptFile(
        projectRoot,
        'hello.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );

      await generator({ root: projectRoot, outDir: '../external-out' }).generate();

      const artifacts = await readdir(path.join(tmpDir, 'external-out'));
      expect(artifacts.sort()).toEqual(['hello.prompt.d.yml.ts', 'hello.prompt.yml.mjs']);
    });

    it.concurrent('should remove only generated orphan files after a rename and preserve manual files and directories', async ({
      tmpDir,
    }) => {
      const { generate } = generator({ root: tmpDir, outDir: 'out' });
      const oldFile = await doWritePromptFile(
        tmpDir,
        'old.prompt.yml',
        definePromptDocumentMock({ entry: defineEmptyPromptEntryMock({ template: 'hello' }) }),
      );
      const newFile = path.join(tmpDir, 'new.prompt.yml');

      await generate();

      await doWriteFile(tmpDir, 'out/manual.ts', '// mine');
      await mkdir(path.join(tmpDir, 'out/subdir.ts'));
      await rename(oldFile, newFile);

      await generate();

      const remaining = await readdir(path.join(tmpDir, 'out'));
      expect(remaining.sort()).toEqual(['manual.ts', 'new.prompt.d.yml.ts', 'new.prompt.yml.mjs', 'subdir.ts']);
    });

    it.concurrent('should succeed cleanly when no prompts match and outDir does not exist yet', async ({ tmpDir }) => {
      await expect(generator({ root: tmpDir, outDir: 'out' }).generate()).resolves.toBeUndefined();
    });
  });
});
