export type PrimitiveKind = 'string' | 'number' | 'boolean';

export interface PrimitiveShape {
  kind: PrimitiveKind;
}

export interface ArrayShape {
  kind: 'array';
  item: Shape | null;
}

export interface FieldShape {
  optional: boolean;
  shape: Shape;
}

export interface ObjectShape {
  kind: 'object';
  fields: Record<string, FieldShape>;
}

export type Shape = PrimitiveShape | ArrayShape | ObjectShape;

export const identifier = /^[a-zA-Z_$][\w$]*$/;

const PRIMITIVE_KINDS = new Set<string>(['string', 'number', 'boolean']);
const RESERVED_FIELD_NAMES = new Set<string>(['this']);

function isPrimitiveKind(value: unknown): value is PrimitiveKind {
  return typeof value === 'string' && PRIMITIVE_KINDS.has(value);
}

function validateFieldName(name: string, rawKey: string, path: string, fields: ObjectShape['fields']): void {
  if (!identifier.test(name)) {
    throw new Error(`Invalid field name "${name}" at ${path}.${rawKey}`);
  }

  if (RESERVED_FIELD_NAMES.has(name) || name in Object.prototype) {
    throw new Error(`Reserved field name "${name}" at ${path}.${rawKey}`);
  }

  if (Object.hasOwn(fields, name)) {
    throw new Error(`Duplicate field "${name}" at ${path}.${rawKey}`);
  }
}

export function parseVariables(variables: object, path = 'variables', seen = new Set<object>()): ObjectShape {
  if (seen.has(variables)) {
    throw new Error(`Circular variable definition at ${path}`);
  }

  seen.add(variables);

  try {
    const fields: ObjectShape['fields'] = Object.create(null);

    for (const [rawKey, value] of Object.entries(variables)) {
      const optional = rawKey.endsWith('?');
      const name = optional ? rawKey.slice(0, -1) : rawKey;

      validateFieldName(name, rawKey, path, fields);

      fields[name] = {
        optional,
        shape: parseShape(value, `${path}.${rawKey}`, seen),
      };
    }

    return { kind: 'object', fields };
  } finally {
    seen.delete(variables);
  }
}

function parseShape(value: unknown, path: string, seen: Set<object>): Shape {
  if (isPrimitiveKind(value)) {
    return { kind: value };
  }

  if (Array.isArray(value)) {
    if (value.length > 1) {
      throw new Error(`Array variable at ${path} must declare at most one item shape`);
    }

    if (seen.has(value)) {
      throw new Error(`Circular variable definition at ${path}`);
    }

    seen.add(value);

    try {
      const item = value.length === 1 ? parseShape(value[0], `${path}[]`, seen) : null;
      return { kind: 'array', item };
    } finally {
      seen.delete(value);
    }
  }

  if (typeof value === 'object' && value !== null) {
    return parseVariables(value, path, seen);
  }

  throw new Error(`Invalid variable shape at ${path}`);
}
