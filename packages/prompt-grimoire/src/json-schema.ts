import type { Shape } from './shape';

export type JsonSchemaTarget = 'draft-07' | 'draft-2020-12' | 'openapi-3.0' | (string & {});

export interface JsonSchemaOptions {
  readonly target?: JsonSchemaTarget;
}

const SUPPORTED_TARGETS = new Set<string>(['draft-07', 'draft-2020-12', 'openapi-3.0']);

const SCHEMA_URIS: Readonly<Record<string, string>> = {
  'draft-07': 'http://json-schema.org/draft-07/schema#',
  'draft-2020-12': 'https://json-schema.org/draft/2020-12/schema',
};

function applyNullable(schema: Record<string, unknown>, shape: Shape, openApi3: boolean): Record<string, unknown> {
  if (shape.kind === 'enum') {
    const enumValues = [...shape.values, null];
    return openApi3 ? { ...schema, enum: enumValues, nullable: true } : { ...schema, enum: enumValues };
  }
  return openApi3 ? { ...schema, nullable: true } : { ...schema, type: [schema.type as string, 'null'] };
}

function convertBaseShape(shape: Shape, openApi3: boolean): Record<string, unknown> {
  const description = shape.description !== undefined ? { description: shape.description } : {};

  switch (shape.kind) {
    case 'string':
    case 'number':
    case 'integer':
    case 'boolean':
      return { type: shape.kind, ...description };
    case 'enum':
      return { enum: [...shape.values], ...description };
    case 'array':
      return shape.item !== null
        ? { type: 'array', items: convertShape(shape.item, openApi3), ...description }
        : openApi3
          ? { type: 'array', items: {}, ...description }
          : { type: 'array', ...description };
    case 'object': {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];

      for (const [name, field] of Object.entries(shape.fields)) {
        properties[name] = convertShape(field.shape, openApi3, field.optional);
        if (!field.optional) required.push(name);
      }

      return { type: 'object', properties, required, additionalProperties: false, ...description };
    }
  }
}

function convertShape(shape: Shape, openApi3: boolean, nullable = false): Record<string, unknown> {
  const schema = convertBaseShape(shape, openApi3);
  return nullable || shape.nullable ? applyNullable(schema, shape, openApi3) : schema;
}

/**
 * Serializes a parsed prompt `Shape` into a fresh, plain JSON Schema object.
 *
 * @param shape - Parsed schema shape to convert
 * @param options - Optional serialization settings such as the JSON Schema draft `target`
 * @returns Newly allocated JSON Schema object (never shares references across calls)
 */
export function shapeToJsonSchema(shape: Shape, options?: JsonSchemaOptions): Record<string, unknown> {
  const target = options?.target;

  if (target !== undefined && !SUPPORTED_TARGETS.has(target)) {
    throw new Error(`Unsupported JSON Schema target "${target}"`);
  }

  const schema = convertShape(shape, target === 'openapi-3.0');
  const schemaUri = target !== undefined && Object.hasOwn(SCHEMA_URIS, target) ? SCHEMA_URIS[target] : undefined;

  return schemaUri ? { $schema: schemaUri, ...schema } : schema;
}
