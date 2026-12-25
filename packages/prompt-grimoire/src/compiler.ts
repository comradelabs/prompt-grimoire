import { z } from 'zod/mini';

import type { CompiledPromptEntry, CompileResult, NamedCompiledPromptEntry, ParsedPromptSource } from './ir';
import type { ParserRegistry } from './parsers/registry';

import { CollectionPromptEmitter, SinglePromptEmitter } from './emit';
import { defaultParserRegistry } from './parsers/registry';
import { identifier, parseVariables } from './shape';
import { precompileTemplate } from './template';

export type { CompileResult };

const templateSchema = z.strictObject({
  version: z.optional(z.number().check(z.int(), z.minimum(1))),
  name: z.string().check(z.minLength(1)),
  variables: z.optional(z.record(z.string(), z.unknown())),
  template: z.string(),
});

export type PromptDocument = Record<string, unknown>;
export type PromptEntry = z.infer<typeof templateSchema>;

export class PromptCompiler {
  private static readonly singleEmitter = new SinglePromptEmitter();
  private static readonly collectionEmitter = new CollectionPromptEmitter();
  private readonly registry: ParserRegistry;

  constructor(registry: ParserRegistry = defaultParserRegistry) {
    this.registry = registry;
  }

  compile(source: string, filename: string): CompileResult {
    const parser = this.registry.resolve(filename);

    if (!parser) {
      throw new Error(`${filename}: Unsupported prompt format`);
    }

    let parsed: ParsedPromptSource;

    try {
      parsed = parser.parse(source);
    } catch (cause) {
      throw new Error(`${filename}: ${PromptCompiler.formatError(cause)}`, { cause });
    }

    return parsed.mode === 'single'
      ? PromptCompiler.singleEmitter.emit(PromptCompiler.compileSingle(parsed.entry, filename))
      : PromptCompiler.collectionEmitter.emit(PromptCompiler.compileCollection(parsed.entries, filename));
  }

  private static compileSingle(entry: Record<string, unknown>, filename: string): CompiledPromptEntry {
    try {
      return PromptCompiler.compileEntry(entry, 't0');
    } catch (cause) {
      throw new Error(`${filename}: ${PromptCompiler.formatError(cause)}`, { cause });
    }
  }

  private static compileCollection(
    entries: Readonly<Record<string, unknown>>,
    filename: string,
  ): readonly NamedCompiledPromptEntry[] {
    const compiled: NamedCompiledPromptEntry[] = [];

    for (const [key, value] of Object.entries(entries)) {
      try {
        PromptCompiler.validateExportKey(key);
        // Exported keys may be JS reserved words (e.g. `class`), so bind to a safe local name.
        compiled.push({ key, ...PromptCompiler.compileEntry(value, `t${compiled.length}`) });
      } catch (cause) {
        throw new Error(`${filename} [${key}]: ${PromptCompiler.formatError(cause)}`, { cause });
      }
    }

    if (compiled.length === 0) {
      throw new Error(`${filename}: Expected at least one named template`);
    }

    return compiled;
  }

  private static compileEntry(value: unknown, binding: string): CompiledPromptEntry {
    const { name, version = 1, template, variables } = templateSchema.parse(value);
    const schema = parseVariables(variables ?? {});
    const spec = precompileTemplate(template, schema);

    return { binding, definition: { name, version, schema }, spec };
  }

  private static validateExportKey(key: string): void {
    if (!identifier.test(key)) {
      throw new Error(`Invalid template export name "${key}"`);
    }

    if (key === 'default' || key in Object.prototype) {
      throw new Error(`Reserved template export name "${key}"`);
    }
  }

  private static formatError(cause: unknown): string {
    return cause instanceof Error ? cause.message : String(cause);
  }
}

const defaultCompiler = new PromptCompiler();

/**
 * Compiles a prompt source file into an ESM module and its companion TypeScript declaration.
 *
 * @param source - Raw prompt file contents
 * @param filename - File path used to select a format parser and label diagnostics
 * @param registry - Optional parser registry overriding `defaultParserRegistry`
 * @returns Emitted JavaScript code and TypeScript declaration
 */
export function compile(source: string, filename: string, registry?: ParserRegistry): CompileResult {
  const compiler = registry ? new PromptCompiler(registry) : defaultCompiler;
  return compiler.compile(source, filename);
}
