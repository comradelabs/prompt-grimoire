import type { SpawnSyncReturns } from 'node:child_process';

import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stringify as stringifyYaml } from 'yaml';

import type { PromptDocument } from '@/compiler';

import { definePromptDocumentMock } from './definePromptDocumentMock';

const CLI_BIN = fileURLToPath(new URL('../../bin/prompt-grimoire.js', import.meta.url));

/** Absolute path to the built `prompt-grimoire/runtime` ESM entry for bundler tests. */
export const RUNTIME_ENTRY = fileURLToPath(new URL('../../dist/runtime.js', import.meta.url));

/**
 * Writes a text file inside a test workspace, creating any missing parent directories.
 *
 * @param root - Base directory (typically `tmpDir` from Vitest `TestContext`)
 * @param relativePath - Path to the file relative to `root`
 * @param content - UTF-8 file contents to write
 * @returns Absolute path to the written file
 *
 * @example
 * ```ts
 * const file = await doWriteFile(tmpDir, 'src/entry.ts', "export const value = 1;\n");
 * ```
 */
export async function doWriteFile(root: string, relativePath: string, content: string): Promise<string> {
  const filePath = path.join(root, relativePath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content);
  return filePath;
}

/**
 * Serializes a prompt document as YAML and writes it into a test workspace.
 *
 * @param root - Base directory (typically `tmpDir` from Vitest `TestContext`)
 * @param relativePath - Path to the `.prompt.yml` file relative to `root`
 * @param document - Prompt document to serialize (defaults to `definePromptDocumentMock()`)
 * @returns Absolute path to the written YAML file
 *
 * @example
 * ```ts
 * const file = await doWritePromptFile(tmpDir, 'src/greet.prompt.yml', {
 *   greet: definePromptEntryMock({ name: 'Greeting', template: 'Hello, {{title}}!' }),
 * });
 * ```
 */
export function doWritePromptFile(
  root: string,
  relativePath: string,
  document: PromptDocument = definePromptDocumentMock(),
): Promise<string> {
  return doWriteFile(root, relativePath, stringifyYaml(document));
}

/**
 * Writes an ESM config module (`export default ...`) into a test workspace.
 *
 * @param root - Base directory (typically `tmpDir` from Vitest `TestContext`)
 * @param relativePath - Path to the `.mjs` config file relative to `root`
 * @param options - JSON-serializable default export value (valid options or an invalid payload for error tests)
 * @returns Absolute path to the written config file
 *
 * @example
 * ```ts
 * await doWriteConfigFile(tmpDir, 'prompt-grimoire.config.mjs', definePromptOptionsMock({ outDir: 'out' }));
 * ```
 */
export function doWriteConfigFile(root: string, relativePath: string, options: unknown): Promise<string> {
  return doWriteFile(root, relativePath, `export default ${JSON.stringify(options)};\n`);
}

/**
 * Runs the `prompt-grimoire` CLI binary in a child Node.js process with UTF-8 output capture.
 *
 * @param args - Command-line arguments passed after `prompt-grimoire`
 * @param cwd - Working directory for the spawned process
 * @returns Synchronous process result containing `status`, `stdout`, and `stderr`
 *
 * @example
 * ```ts
 * const result = doRunCli(['generate', '--config', 'configs/grimoire.mjs'], tmpDir);
 * expect(result.status).toBe(0);
 * ```
 */
export function doRunCli(args: string[], cwd: string): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [CLI_BIN, ...args], { cwd, encoding: 'utf8' });
}

/**
 * Dynamically imports an ESM module from an absolute filesystem path (such as a freshly built bundle in `tmpDir`).
 *
 * @typeParam T - Expected shape of the module's exports
 * @param filePath - Absolute path to the ESM file
 * @returns Promise resolving to the imported module namespace
 *
 * @example
 * ```ts
 * const built = await doImportModule<{ run: (who: string) => string }>(path.join(tmpDir, 'dist/bundle.mjs'));
 * expect(built.run('Vite')).toBe('Hello, Vite!');
 * ```
 */
export function doImportModule<T>(filePath: string): Promise<T> {
  return import(pathToFileURL(filePath).href) as Promise<T>;
}
