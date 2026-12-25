import { z } from 'zod/mini';

import type {
  CompiledPromptEntry,
  CompileResult,
  NamedCompiledPromptEntry,
  ParsedPromptSource,
  TemplateDefinition,
} from './ir';
import type { ParserRegistry } from './parsers/registry';

import { CollectionPromptEmitter, SinglePromptEmitter } from './emit';
import { defaultParserRegistry } from './parsers/registry';
import { identifier, parseObjectShape } from './shape';
import { precompileTemplate } from './template';

export type { CompileResult };

const templateSchema = z.strictObject({
  version: z.optional(z.number().check(z.int(), z.minimum(1))),
  name: z.string().check(z.minLength(1)),
  variables: z.optional(z.record(z.string(), z.unknown())),
  output: z.optional(z.record(z.string(), z.unknown())),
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
        const typePrefix = PromptCompiler.toPascalCase(key);
        // Exported keys may be JS reserved words (e.g. `class`), so bind to a safe local name.
        compiled.push({ key, typePrefix, ...PromptCompiler.compileEntry(value, `t${compiled.length}`) });
      } catch (cause) {
        throw new Error(`${filename} [${key}]: ${PromptCompiler.formatError(cause)}`, { cause });
      }
    }

    if (compiled.length === 0) {
      throw new Error(`${filename}: Expected at least one named template`);
    }

    PromptCompiler.validateTypeCollisions(compiled, filename);

    return compiled;
  }

  private static compileEntry(value: unknown, binding: string): CompiledPromptEntry {
    const { name, version = 1, template, variables, output } = templateSchema.parse(value);
    const schema = parseObjectShape(variables ?? {}, 'variables');
    const definition: TemplateDefinition = { name, version, schema };

    if (output) {
      definition.output = parseObjectShape(output, 'output');
    }

    return { binding, definition, spec: precompileTemplate(template, schema) };
  }

  private static validateExportKey(key: string): void {
    if (!identifier.test(key)) {
      throw new Error(`Invalid template export name "${key}"`);
    }

    if (key === 'default' || key in Object.prototype) {
      throw new Error(`Reserved template export name "${key}"`);
    }
  }

  private static toPascalCase(key: string): string {
    const segments = key.split(/_+/).filter(Boolean);
    const pascal = segments.map((segment) => segment[0].toUpperCase() + segment.slice(1)).join('');
    return pascal !== '' && /^[a-zA-Z_$]/.test(pascal) ? pascal : key;
  }

  private static validateTypeCollisions(entries: readonly NamedCompiledPromptEntry[], filename: string): void {
    const exportKeys = new Set(entries.map((entry) => entry.key));
    const seenTypes = new Map<string, string>();

    for (const entry of entries) {
      const typeNames = [`${entry.typePrefix}Input`];
      if (entry.definition.output) {
        typeNames.push(`${entry.typePrefix}Output`);
      }

      for (const typeName of typeNames) {
        const existingKey = seenTypes.get(typeName);

        if (existingKey !== undefined) {
          throw new Error(
            `${filename} [${entry.key}]: Generated type name "${typeName}" collides with template "${existingKey}"`,
          );
        }

        if (exportKeys.has(typeName)) {
          throw new Error(
            `${filename} [${entry.key}]: Generated type name "${typeName}" collides with template export "${typeName}"`,
          );
        }

        seenTypes.set(typeName, entry.key);
      }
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
