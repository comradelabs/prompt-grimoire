export type PrimitiveKind = 'string' | 'number' | 'integer' | 'boolean';

export type EnumValue = string | number | boolean;

export interface ShapeMetadata {
  description?: string;
  nullable?: boolean;
}

export interface PrimitiveShape extends ShapeMetadata {
  kind: PrimitiveKind;
}

export interface EnumShape extends ShapeMetadata {
  kind: 'enum';
  values: EnumValue[];
}

export interface ArrayShape extends ShapeMetadata {
  kind: 'array';
  item: Shape | null;
}

export interface FieldShape {
  optional: boolean;
  shape: Shape;
}

export interface ObjectShape extends ShapeMetadata {
  kind: 'object';
  fields: Record<string, FieldShape>;
}

export type Shape = PrimitiveShape | EnumShape | ArrayShape | ObjectShape;

export const identifier = /^[a-zA-Z_$][\w$]*$/;

const PRIMITIVE_KINDS = new Set<string>(['string', 'number', 'integer', 'boolean']);
const RESERVED_FIELD_NAMES = new Set<string>(['this']);
const METADATA_KEYS = new Set<string>(['$type', '$enum', '$description', '$nullable']);

function isPrimitiveKind(value: unknown): value is PrimitiveKind {
  return typeof value === 'string' && PRIMITIVE_KINDS.has(value);
}

function isEnumValue(value: unknown): value is EnumValue {
  return (
    typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
  );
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

function parseDescription(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new Error(`"$description" at ${path}.$description must be a string`);
  }

  return value;
}

function parseNullable(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`"$nullable" at ${path}.$nullable must be a boolean`);
  }

  return value;
}

function buildMetadata(description: string | undefined, nullable: boolean): ShapeMetadata {
  const metadata: ShapeMetadata = {};

  if (description !== undefined) {
    metadata.description = description;
  }

  if (nullable) {
    metadata.nullable = true;
  }

  return metadata;
}

function parseEnumValues(value: unknown, path: string): EnumValue[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`"$enum" at ${path}.$enum must be a non-empty array of primitive values`);
  }

  const values: EnumValue[] = [];
  const seenValues = new Set<EnumValue>();

  for (const item of value) {
    if (!isEnumValue(item)) {
      throw new Error(`"$enum" at ${path}.$enum must contain only string, number, or boolean values`);
    }

    if (seenValues.has(item)) {
      throw new Error(`Duplicate "$enum" value ${JSON.stringify(item)} at ${path}.$enum`);
    }

    seenValues.add(item);
    values.push(item);
  }

  return values;
}

function parseArrayShape(value: unknown[], path: string, seen: Set<object>, metadata: ShapeMetadata = {}): ArrayShape {
  if (value.length > 1) {
    throw new Error(`Array schema at ${path} must declare at most one item shape`);
  }

  if (seen.has(value)) {
    throw new Error(`Circular schema definition at ${path}`);
  }

  seen.add(value);

  try {
    const item = value.length === 1 ? parseShape(value[0], `${path}[]`, seen) : null;
    return { kind: 'array', item, ...metadata };
  } finally {
    seen.delete(value);
  }
}

function parseTypeDescriptor(value: unknown, path: string, seen: Set<object>, metadata: ShapeMetadata): Shape {
  if (isPrimitiveKind(value)) {
    return { kind: value, ...metadata };
  }

  if (Array.isArray(value)) {
    return parseArrayShape(value, `${path}.$type`, seen, metadata);
  }

  if (typeof value === 'object' && value !== null) {
    throw new Error(`"$type" at ${path}.$type cannot be an object; declare "$description" alongside object fields`);
  }

  throw new Error(`Invalid "$type" at ${path}.$type`);
}

function parseObjectOrDescriptor(raw: object, path: string, seen: Set<object>, requireObject: boolean): Shape {
  if (seen.has(raw)) {
    throw new Error(`Circular schema definition at ${path}`);
  }

  seen.add(raw);

  try {
    const entries = Object.entries(raw);
    const fieldEntries: [string, unknown][] = [];
    let hasType = false;
    let typeValue: unknown;
    let hasEnum = false;
    let enumValue: unknown;
    let description: string | undefined;
    let hasNullable = false;
    let nullable = false;

    for (const [rawKey, value] of entries) {
      if (rawKey.startsWith('$')) {
        if (!METADATA_KEYS.has(rawKey)) {
          throw new Error(`Unknown schema metadata key "${rawKey}" at ${path}.${rawKey}`);
        }

        if (rawKey === '$type') {
          hasType = true;
          typeValue = value;
        } else if (rawKey === '$enum') {
          hasEnum = true;
          enumValue = value;
        } else if (rawKey === '$description') {
          description = parseDescription(value, path);
        } else {
          hasNullable = true;
          nullable = parseNullable(value, path);
        }
      } else {
        fieldEntries.push([rawKey, value]);
      }
    }

    if (hasType && hasEnum) {
      throw new Error(`Schema at ${path} cannot specify both "$type" and "$enum"`);
    }

    if (requireObject && (hasType || hasEnum)) {
      throw new Error(`Schema at ${path} must be an object and cannot use "${hasType ? '$type' : '$enum'}"`);
    }

    if (requireObject && hasNullable) {
      throw new Error(`Schema at ${path} must be a non-nullable object and cannot use "$nullable"`);
    }

    if ((hasType || hasEnum) && fieldEntries.length > 0) {
      throw new Error(`Schema at ${path} cannot combine "${hasType ? '$type' : '$enum'}" with object fields`);
    }

    const metadata = buildMetadata(description, nullable);

    if (hasType) {
      return parseTypeDescriptor(typeValue, path, seen, metadata);
    }

    if (hasEnum) {
      const values = parseEnumValues(enumValue, path);
      return { kind: 'enum', values, ...metadata };
    }

    const fields: ObjectShape['fields'] = Object.create(null);

    for (const [rawKey, value] of fieldEntries) {
      const optional = rawKey.endsWith('?');
      const name = optional ? rawKey.slice(0, -1) : rawKey;

      validateFieldName(name, rawKey, path, fields);

      fields[name] = {
        optional,
        shape: parseShape(value, `${path}.${rawKey}`, seen),
      };
    }

    return { kind: 'object', fields, ...metadata };
  } finally {
    seen.delete(raw);
  }
}

function parseShape(value: unknown, path: string, seen: Set<object>): Shape {
  if (isPrimitiveKind(value)) {
    return { kind: value };
  }

  if (Array.isArray(value)) {
    return parseArrayShape(value, path, seen);
  }

  if (typeof value === 'object' && value !== null) {
    return parseObjectOrDescriptor(value, path, seen, false);
  }

  throw new Error(`Invalid schema shape at ${path}`);
}

/**
 * Parses a raw schema mapping (such as `variables` or `output`) into a validated `ObjectShape`.
 *
 * @param raw - Plain object mapping field names (with optional trailing `?`) and `$description` to shapes
 * @param rootPath - Diagnostic path prefix used in error messages (e.g. `'variables'` or `'output'`)
 * @returns Parsed `ObjectShape` representation
 */
export function parseObjectShape(raw: object, rootPath = 'variables'): ObjectShape {
  return parseObjectOrDescriptor(raw, rootPath, new Set<object>(), true) as ObjectShape;
}
