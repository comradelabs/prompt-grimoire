import { randomUUID } from 'node:crypto';
import { glob, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { PromptOptions, ResolvedConfig } from './config';
import type {
  CompiledPrompt,
  InferInput,
  InferOutput,
  OutputParseResult,
  OutputSchema,
  StructuredCompiledPrompt,
} from './runtime';

import { compile } from './compiler';
import { GENERATED_BANNER, isInside, resolveConfig, toPosixPath } from './config';

export type {
  CompiledPrompt,
  InferInput,
  InferOutput,
  OutputParseResult,
  OutputSchema,
  PromptOptions,
  ResolvedConfig,
  StructuredCompiledPrompt,
};

export interface EmitResult {
  code: string;
  files: [output: string, declaration: string];
}

export interface Generator {
  readonly config: ResolvedConfig;
  matches(file: string): boolean;
  emit(file: string): Promise<EmitResult>;
  generate(): Promise<void>;
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function planArtifactWrite(file: string, content: string): Promise<{ file: string; content: string } | null> {
  const previous = await readIfPresent(file);

  if (previous === content) {
    return null;
  }

  if (previous !== null && !previous.startsWith(GENERATED_BANNER)) {
    throw new Error(`Refusing to overwrite ${file}`);
  }

  return { file, content };
}

async function writeArtifactAtomic(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tempFile = `${file}.${randomUUID()}.tmp`;

  try {
    await writeFile(tempFile, content);
    await rename(tempFile, file);
  } finally {
    await rm(tempFile, { force: true });
  }
}

function getArtifactPaths(root: string, outDir: string, file: string): [output: string, declaration: string] {
  const target = path.join(outDir, path.relative(root, file));
  const extension = path.extname(target);
  const stem = target.slice(0, target.length - extension.length);

  return [`${target}.mjs`, `${stem}.d${extension}.ts`];
}

function isExcluded(relative: string, exclude: readonly string[]): boolean {
  const segments = relative.split('/');
  let prefix = '';

  for (const segment of segments) {
    prefix = prefix === '' ? segment : `${prefix}/${segment}`;

    if (exclude.some((pattern) => path.posix.matchesGlob(prefix, pattern))) {
      return true;
    }
  }

  return false;
}

export function generator(options: PromptOptions = {}, base = process.cwd()): Generator {
  const config = resolveConfig(options, base);
  const { root, outDir, include, exclude } = config;

  function matches(file: string): boolean {
    const resolved = path.resolve(root, file);

    if (!isInside(root, resolved) || isInside(outDir, resolved)) {
      return false;
    }

    const relative = toPosixPath(path.relative(root, resolved));

    if (isExcluded(relative, exclude)) {
      return false;
    }

    return include.some((pattern) => path.posix.matchesGlob(relative, pattern));
  }

  async function emit(file: string): Promise<EmitResult> {
    const resolved = path.resolve(root, file);

    if (!isInside(root, resolved)) {
      throw new Error(`File ${file} is outside root ${root}`);
    }

    const source = await readFile(resolved, 'utf8');
    const result = compile(source, resolved);
    const [output, declaration] = getArtifactPaths(root, outDir, resolved);

    // Check both artifacts before writing so a protected file cannot leave partial output.
    const plannedWrites = await Promise.all([
      planArtifactWrite(output, `${GENERATED_BANNER}${result.code}\n`),
      planArtifactWrite(declaration, `${GENERATED_BANNER}${result.declaration}\n`),
    ]);

    for (const write of plannedWrites) {
      if (write !== null) {
        await writeArtifactAtomic(write.file, write.content);
      }
    }

    return { code: result.code, files: [output, declaration] };
  }

  async function generate(): Promise<void> {
    const activeArtifacts = new Set<string>();

    for await (const entry of glob('**/*', { cwd: root, withFileTypes: true, exclude: [...exclude] })) {
      if (!entry.isFile()) continue;

      const file = path.join(entry.parentPath, entry.name);

      if (!matches(file)) continue;

      const { files } = await emit(file);

      for (const artifact of files) {
        activeArtifacts.add(artifact);
      }
    }

    for await (const entry of glob('**/*.{mjs,ts}', { cwd: outDir, withFileTypes: true })) {
      if (!entry.isFile()) continue;

      const file = path.join(entry.parentPath, entry.name);

      if (activeArtifacts.has(file)) continue;

      const content = await readIfPresent(file);

      if (content?.startsWith(GENERATED_BANNER)) {
        await rm(file, { force: true });
      }
    }
  }

  return { config, matches, emit, generate };
}
