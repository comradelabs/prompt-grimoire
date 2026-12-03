import { parse as parseYaml } from 'yaml';
import { z } from 'zod/mini';

import type { CompiledTemplate } from './emit';

import { emitDeclaration, emitModule } from './emit';
import { identifier, parseVariables } from './shape';
import { precompileTemplate } from './template';

export interface CompileResult {
  code: string;
  declaration: string;
}

const documentSchema = z.record(z.string(), z.unknown());

const templateSchema = z.strictObject({
  version: z.optional(z.number().check(z.int(), z.minimum(1))),
  name: z.string().check(z.minLength(1)),
  variables: z.optional(z.record(z.string(), z.unknown())),
  template: z.string(),
});

export type PromptDocument = z.infer<typeof documentSchema>;
export type PromptEntry = z.infer<typeof templateSchema>;

function formatError(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function compileTemplate(key: string, value: unknown, index: number): CompiledTemplate {
  if (!identifier.test(key)) {
    throw new Error(`Invalid template export name "${key}"`);
  }

  if (key === 'default' || key in Object.prototype) {
    throw new Error(`Reserved template export name "${key}"`);
  }

  const { name, version = 1, template, variables } = templateSchema.parse(value);
  const schema = parseVariables(variables ?? {});
  const spec = precompileTemplate(template, schema);

  return {
    key,
    // Exported keys may be JS reserved words (e.g. `class`), so bind to a safe local name.
    binding: `t${index}`,
    definition: { name, version, schema },
    spec,
  };
}

export function compile(source: string, filename: string): CompileResult {
  let document: Record<string, unknown>;

  try {
    document = documentSchema.parse(parseYaml(source));
  } catch (cause) {
    throw new Error(`${filename}: ${formatError(cause)}`, { cause });
  }

  const templates: CompiledTemplate[] = [];

  for (const [key, value] of Object.entries(document)) {
    try {
      templates.push(compileTemplate(key, value, templates.length));
    } catch (cause) {
      throw new Error(`${filename} [${key}]: ${formatError(cause)}`, { cause });
    }
  }

  if (templates.length === 0) {
    throw new Error(`${filename}: Expected at least one named template`);
  }

  return {
    code: emitModule(templates),
    declaration: emitDeclaration(templates),
  };
}
