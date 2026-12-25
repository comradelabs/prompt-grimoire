import { describe, expect, it } from 'vitest';

import { parseObjectShape } from '@/shape';

describe('parseObjectShape', () => {
  describe('Valid Schemas', () => {
    it.concurrent('should parse primitive types including integer', () => {
      const shape = parseObjectShape({ a: 'string', b: 'number', c: 'integer', d: 'boolean' });

      expect(shape).toEqual({
        kind: 'object',
        fields: {
          a: { optional: false, shape: { kind: 'string' } },
          b: { optional: false, shape: { kind: 'number' } },
          c: { optional: false, shape: { kind: 'integer' } },
          d: { optional: false, shape: { kind: 'boolean' } },
        },
      });
    });

    it.concurrent('should parse $type descriptors for primitives and arrays with $description', () => {
      const shape = parseObjectShape({
        title: { $type: 'string', $description: 'Document title' },
        count: { $type: 'integer', $description: 'Total count' },
        tags: { $type: ['string'], $description: 'Tag list' },
        raw: { $type: [], $description: 'Untyped list' },
        'optionalItems?': { $type: [{ id: 'integer' }], $description: 'Optional items' },
      });

      expect(shape).toEqual({
        kind: 'object',
        fields: {
          title: { optional: false, shape: { kind: 'string', description: 'Document title' } },
          count: { optional: false, shape: { kind: 'integer', description: 'Total count' } },
          tags: { optional: false, shape: { kind: 'array', item: { kind: 'string' }, description: 'Tag list' } },
          raw: { optional: false, shape: { kind: 'array', item: null, description: 'Untyped list' } },
          optionalItems: {
            optional: true,
            shape: {
              kind: 'array',
              item: { kind: 'object', fields: { id: { optional: false, shape: { kind: 'integer' } } } },
              description: 'Optional items',
            },
          },
        },
      });
    });

    it.concurrent('should parse $enum descriptors for string, number, boolean, and mixed values', () => {
      const shape = parseObjectShape({
        severity: { $enum: ['low', 'medium', 'high'], $description: 'Issue severity' },
        level: { $enum: [1, 2, 3] },
        flag: { $enum: [true] },
        mixed: { $enum: ['auto', 0, false] },
      });

      expect(shape).toEqual({
        kind: 'object',
        fields: {
          severity: {
            optional: false,
            shape: { kind: 'enum', values: ['low', 'medium', 'high'], description: 'Issue severity' },
          },
          level: { optional: false, shape: { kind: 'enum', values: [1, 2, 3] } },
          flag: { optional: false, shape: { kind: 'enum', values: [true] } },
          mixed: { optional: false, shape: { kind: 'enum', values: ['auto', 0, false] } },
        },
      });
    });

    it.concurrent('should attach $description directly to root and nested objects and work identically for output', () => {
      const raw = {
        $description: 'Root output',
        meta: { $description: 'Nested metadata', author: 'string' },
        empty: { $description: 'Empty object' },
      };

      expect(parseObjectShape(raw, 'output')).toEqual(parseObjectShape(raw, 'variables'));
      expect(parseObjectShape(raw, 'output')).toEqual({
        kind: 'object',
        description: 'Root output',
        fields: {
          meta: {
            optional: false,
            shape: {
              kind: 'object',
              description: 'Nested metadata',
              fields: { author: { optional: false, shape: { kind: 'string' } } },
            },
          },
          empty: { optional: false, shape: { kind: 'object', description: 'Empty object', fields: {} } },
        },
      });
    });

    it.concurrent('should parse $nullable on primitives, enums, arrays, array items, and objects and omit when false', () => {
      const shape = parseObjectShape(
        {
          nullableString: { $type: 'string', $nullable: true },
          nonNullableString: { $type: 'string', $nullable: false },
          nullableEnum: { $enum: ['a', 'b'], $nullable: true },
          nullableArray: { $type: ['string'], $nullable: true },
          nullableItems: [{ $type: 'integer', $nullable: true }],
          nullableObject: { $nullable: true, foo: 'string' },
          emptyNullableObject: { $nullable: true, $description: 'Empty nullable' },
        },
        'output',
      );

      expect(shape).toEqual({
        kind: 'object',
        fields: {
          nullableString: { optional: false, shape: { kind: 'string', nullable: true } },
          nonNullableString: { optional: false, shape: { kind: 'string' } },
          nullableEnum: { optional: false, shape: { kind: 'enum', values: ['a', 'b'], nullable: true } },
          nullableArray: { optional: false, shape: { kind: 'array', item: { kind: 'string' }, nullable: true } },
          nullableItems: { optional: false, shape: { kind: 'array', item: { kind: 'integer', nullable: true } } },
          nullableObject: {
            optional: false,
            shape: { kind: 'object', nullable: true, fields: { foo: { optional: false, shape: { kind: 'string' } } } },
          },
          emptyNullableObject: {
            optional: false,
            shape: { kind: 'object', nullable: true, description: 'Empty nullable', fields: {} },
          },
        },
      });
      expect('nullable' in shape.fields.nonNullableString.shape).toBe(false);
    });
  });

  describe('Validation Errors', () => {
    it.concurrent('should reject unknown $-prefixed metadata keys', () => {
      expect(() => parseObjectShape({ $unknown: 'x' }, 'output')).toThrow(
        'Unknown schema metadata key "$unknown" at output.$unknown',
      );
      expect(() => parseObjectShape({ field: { $type: 'string', $default: 'a' } }, 'variables')).toThrow(
        'Unknown schema metadata key "$default" at variables.field.$default',
      );
      expect(() => parseObjectShape({ '$type?': 'string' }, 'output')).toThrow(
        'Unknown schema metadata key "$type?" at output.$type?',
      );
    });

    it.concurrent('should reject conflicting combinations of $type, $enum, and object fields', () => {
      expect(() => parseObjectShape({ x: { $type: 'string', $enum: ['a'] } }, 'output')).toThrow(
        'Schema at output.x cannot specify both "$type" and "$enum"',
      );
      expect(() => parseObjectShape({ x: { $type: 'string', extra: 'number' } }, 'output')).toThrow(
        'Schema at output.x cannot combine "$type" with object fields',
      );
      expect(() => parseObjectShape({ x: { $enum: ['a'], extra: 'number' } }, 'output')).toThrow(
        'Schema at output.x cannot combine "$enum" with object fields',
      );
      expect(() => parseObjectShape({ $type: 'string' }, 'output')).toThrow(
        'Schema at output must be an object and cannot use "$type"',
      );
      expect(() => parseObjectShape({ $enum: ['a'] }, 'variables')).toThrow(
        'Schema at variables must be an object and cannot use "$enum"',
      );
      expect(() => parseObjectShape({ $nullable: true }, 'output')).toThrow(
        'Schema at output must be a non-nullable object and cannot use "$nullable"',
      );
      expect(() => parseObjectShape({ $nullable: false }, 'variables')).toThrow(
        'Schema at variables must be a non-nullable object and cannot use "$nullable"',
      );
    });

    it.concurrent('should reject object and invalid values for $type', () => {
      expect(() => parseObjectShape({ x: { $type: { a: 'string' } } }, 'output')).toThrow(
        '"$type" at output.x.$type cannot be an object; declare "$description" alongside object fields',
      );
      expect(() => parseObjectShape({ x: { $type: 'float' } }, 'output')).toThrow('Invalid "$type" at output.x.$type');
      expect(() => parseObjectShape({ x: { $type: null } }, 'output')).toThrow('Invalid "$type" at output.x.$type');
      expect(() => parseObjectShape({ x: { $type: ['string', 'number'] } }, 'output')).toThrow(
        'Array schema at output.x.$type must declare at most one item shape',
      );
    });

    it.concurrent('should validate $enum is a non-empty array of unique primitive values', () => {
      expect(() => parseObjectShape({ x: { $enum: [] } }, 'output')).toThrow(
        '"$enum" at output.x.$enum must be a non-empty array of primitive values',
      );
      expect(() => parseObjectShape({ x: { $enum: 'a' } }, 'output')).toThrow(
        '"$enum" at output.x.$enum must be a non-empty array of primitive values',
      );
      expect(() => parseObjectShape({ x: { $enum: ['a', null] } }, 'output')).toThrow(
        '"$enum" at output.x.$enum must contain only string, number, or boolean values',
      );
      expect(() => parseObjectShape({ x: { $enum: [{}] } }, 'output')).toThrow(
        '"$enum" at output.x.$enum must contain only string, number, or boolean values',
      );
      expect(() => parseObjectShape({ x: { $enum: [Number.NaN] } }, 'output')).toThrow(
        '"$enum" at output.x.$enum must contain only string, number, or boolean values',
      );
      expect(() => parseObjectShape({ x: { $enum: ['a', 'a'] } }, 'output')).toThrow(
        'Duplicate "$enum" value "a" at output.x.$enum',
      );
      expect(() => parseObjectShape({ x: { $enum: [1, 1] } }, 'output')).toThrow(
        'Duplicate "$enum" value 1 at output.x.$enum',
      );
    });

    it.concurrent('should reject non-string $description and non-boolean $nullable values', () => {
      expect(() => parseObjectShape({ $description: 123 }, 'output')).toThrow(
        '"$description" at output.$description must be a string',
      );
      expect(() => parseObjectShape({ x: { $type: 'string', $description: null } }, 'output')).toThrow(
        '"$description" at output.x.$description must be a string',
      );
      expect(() => parseObjectShape({ x: { $type: 'string', $nullable: 'yes' } }, 'output')).toThrow(
        '"$nullable" at output.x.$nullable must be a boolean',
      );
      expect(() => parseObjectShape({ nested: { $nullable: 1 } }, 'output')).toThrow(
        '"$nullable" at output.nested.$nullable must be a boolean',
      );
    });

    it.concurrent('should reject circular references inside $type arrays', () => {
      const cyclicArray: unknown[] = [];
      cyclicArray.push(cyclicArray);

      expect(() => parseObjectShape({ x: { $type: cyclicArray } }, 'output')).toThrow(
        'Circular schema definition at output.x.$type[]',
      );
    });
  });
});
