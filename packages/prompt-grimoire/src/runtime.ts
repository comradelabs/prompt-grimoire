import type { ZodMiniType } from 'zod/mini';

import Handlebars from 'handlebars/runtime.js';
import {
  array,
  boolean,
  int,
  literal,
  nullable,
  nullish,
  number,
  object,
  string,
  union,
  unknown,
  enum as zodEnum,
} from 'zod/mini';

import type { TemplateDefinition } from './ir';
import type { ObjectShape, Shape } from './shape';
import type { TemplateSpec } from './template';

import { shapeToJsonSchema } from './json-schema';

type RequiredKeys<T> = {
  [K in keyof T]-?: Record<string, never> extends Pick<T, K> ? never : K;
}[keyof T];

type RenderArgs<TInput> = [RequiredKeys<TInput>] extends [never] ? [data?: TInput] : [data: TInput];

export interface CompiledPrompt<TInput = Record<string, never>> {
  readonly name: string;
  readonly version: number;
  render(...args: RenderArgs<TInput>): string;
}

export type OutputParseResult<TOutput> =
  | { readonly success: true; readonly data: TOutput }
  | { readonly success: false; readonly error: TypeError };

export interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

export type StandardSchemaResult<TOutput> =
  | { readonly value: TOutput; readonly issues?: undefined }
  | { readonly issues: readonly StandardSchemaIssue[] };

export interface StandardJsonSchemaOptions {
  readonly target: 'draft-2020-12' | 'draft-07' | 'openapi-3.0' | ({} & string);
  readonly libraryOptions?: Readonly<Record<string, unknown>> | undefined;
}

export interface StandardJsonSchemaConverter {
  readonly input: (options: StandardJsonSchemaOptions) => Record<string, unknown>;
  readonly output: (options: StandardJsonSchemaOptions) => Record<string, unknown>;
}

export interface StandardProps<TOutput> {
  readonly version: 1;
  readonly vendor: 'prompt-grimoire';
  readonly validate: (value: unknown) => StandardSchemaResult<TOutput>;
  readonly jsonSchema: StandardJsonSchemaConverter;
  readonly types?:
    | {
        readonly input: unknown;
        readonly output: TOutput;
      }
    | undefined;
}

export interface OutputSchema<TOutput = unknown> {
  readonly jsonSchema: Readonly<Record<string, unknown>>;
  parse(data: unknown): TOutput;
  safeParse(data: unknown): OutputParseResult<TOutput>;
  readonly '~standard': StandardProps<TOutput>;
}

export interface StructuredCompiledPrompt<
  TInput = Record<string, never>,
  TOutput = unknown,
> extends CompiledPrompt<TInput> {
  readonly outputSchema: OutputSchema<TOutput>;
}

export type InferInput<T> = T extends CompiledPrompt<infer TInput> ? TInput : never;

export type InferOutput<T> = T extends { readonly outputSchema: OutputSchema<infer TOutput> } ? TOutput : never;

// Isolate from the global Handlebars runtime so host mutations cannot affect prompt rendering.
const handlebars = Handlebars.create();

function buildBaseValidator(shape: Shape): ZodMiniType {
  switch (shape.kind) {
    case 'string':
      return string();
    case 'number':
      return number();
    case 'integer':
      return int();
    case 'boolean':
      return boolean();
    case 'enum': {
      if (shape.values.every((value): value is string => typeof value === 'string')) {
        return zodEnum(shape.values);
      }

      if (shape.values.length === 1) {
        return literal(shape.values[0]);
      }

      return union(shape.values.map((value) => literal(value)));
    }
    case 'array':
      return array(buildValidator(shape.item));
    case 'object': {
      const fields: Record<string, ZodMiniType> = Object.create(null);

      for (const [name, field] of Object.entries(shape.fields)) {
        const fieldSchema = buildValidator(field.shape);
        fields[name] = field.optional ? nullish(fieldSchema) : fieldSchema;
      }

      return object(fields);
    }
  }
}

function buildValidator(shape: Shape | null): ZodMiniType {
  if (shape === null) return unknown();
  const validator = buildBaseValidator(shape);
  return shape.nullable ? nullable(validator) : validator;
}

function createOutputSchema<TOutput = unknown>(name: string, outputShape: ObjectShape): OutputSchema<TOutput> {
  const validator = buildValidator(outputShape);

  const toJsonSchema = (options: StandardJsonSchemaOptions): Record<string, unknown> => {
    return shapeToJsonSchema(outputShape, { target: options.target });
  };

  return {
    get jsonSchema(): Readonly<Record<string, unknown>> {
      return shapeToJsonSchema(outputShape);
    },
    parse(data: unknown): TOutput {
      const result = validator.safeParse(data);

      if (!result.success) {
        throw new TypeError(`${name}: ${result.error.message}`, { cause: result.error });
      }

      return result.data as TOutput;
    },
    safeParse(data: unknown): OutputParseResult<TOutput> {
      const result = validator.safeParse(data);

      if (!result.success) {
        return {
          success: false,
          error: new TypeError(`${name}: ${result.error.message}`, { cause: result.error }),
        };
      }

      return { success: true, data: result.data as TOutput };
    },
    '~standard': {
      version: 1,
      vendor: 'prompt-grimoire',
      validate(value: unknown): StandardSchemaResult<TOutput> {
        const result = validator.safeParse(value);
        return result.success
          ? { value: result.data as TOutput }
          : { issues: result.error.issues.map((i) => ({ message: i.message, path: i.path })) };
      },
      jsonSchema: { input: toJsonSchema, output: toJsonSchema },
    },
  };
}

export function createTemplate(
  definition: TemplateDefinition,
  spec: TemplateSpec,
): CompiledPrompt<unknown> | StructuredCompiledPrompt<unknown, unknown> {
  const { name, version, schema, output } = definition;
  const validator = buildValidator(schema);
  const renderTemplate = handlebars.template(spec);

  const prompt: CompiledPrompt<unknown> = {
    name,
    version,
    render(data: unknown = {}) {
      const result = validator.safeParse(data);

      if (!result.success) {
        throw new TypeError(`${name}: ${result.error.message}`, { cause: result.error });
      }

      return renderTemplate(result.data);
    },
  };

  return output !== undefined ? { ...prompt, outputSchema: createOutputSchema(name, output) } : prompt;
}
