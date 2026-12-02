import type { ZodMiniType } from 'zod/mini';

import Handlebars from 'handlebars/runtime.js';
import { array, boolean, nullish, number, object, string, unknown } from 'zod/mini';

import type { TemplateDefinition } from './emit';
import type { Shape } from './shape';
import type { TemplateSpec } from './template';

export interface CompiledPrompt {
  readonly name: string;
  readonly version: number;
  render(data?: unknown): string;
}

// Isolate from the global Handlebars runtime so host mutations cannot affect prompt rendering.
const handlebars = Handlebars.create();

function buildValidator(shape: Shape | null): ZodMiniType {
  if (shape === null) {
    return unknown();
  }

  switch (shape.kind) {
    case 'string':
      return string();
    case 'number':
      return number();
    case 'boolean':
      return boolean();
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

export function createTemplate(definition: TemplateDefinition, spec: TemplateSpec): CompiledPrompt {
  const { name, version, schema } = definition;
  const validator = buildValidator(schema);
  const renderTemplate = handlebars.template(spec);

  return {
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
}
