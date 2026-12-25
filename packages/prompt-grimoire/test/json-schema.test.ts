import { describe, expect, it } from 'vitest';

import { shapeToJsonSchema } from '@/json-schema';
import { parseObjectShape } from '@/shape';

describe('shapeToJsonSchema', () => {
  it.concurrent('should serialize primitives, integer, enums, arrays, and nested objects', () => {
    const shape = parseObjectShape(
      {
        $description: 'Review response',
        summary: { $type: 'string', $description: 'One-line summary' },
        score: 'number',
        count: 'integer',
        approved: 'boolean',
        severity: { $enum: ['low', 'medium', 'high'], $description: 'Severity level' },
        tags: { $type: ['string'], $description: 'Tags' },
        raw: [],
        meta: { $description: 'Metadata', author: 'string' },
      },
      'output',
    );

    expect(shapeToJsonSchema(shape)).toEqual({
      type: 'object',
      description: 'Review response',
      properties: {
        summary: { type: 'string', description: 'One-line summary' },
        score: { type: 'number' },
        count: { type: 'integer' },
        approved: { type: 'boolean' },
        severity: { enum: ['low', 'medium', 'high'], description: 'Severity level' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Tags' },
        raw: { type: 'array' },
        meta: {
          type: 'object',
          description: 'Metadata',
          properties: { author: { type: 'string' } },
          required: ['author'],
          additionalProperties: false,
        },
      },
      required: ['summary', 'score', 'count', 'approved', 'severity', 'tags', 'raw', 'meta'],
      additionalProperties: false,
    });
  });

  it.concurrent('should omit optional fields from required and make them nullable', () => {
    const shape = parseObjectShape(
      {
        requiredField: 'string',
        'optString?': { $type: 'string', $description: 'Optional note' },
        'optInt?': 'integer',
        'optEnum?': { $enum: ['a', 'b'] },
        'optTypedArray?': ['number'],
        'optUntypedArray?': [],
        'optObject?': { nested: 'boolean' },
      },
      'output',
    );

    expect(shapeToJsonSchema(shape)).toEqual({
      type: 'object',
      properties: {
        requiredField: { type: 'string' },
        optString: { type: ['string', 'null'], description: 'Optional note' },
        optInt: { type: ['integer', 'null'] },
        optEnum: { enum: ['a', 'b', null] },
        optTypedArray: { type: ['array', 'null'], items: { type: 'number' } },
        optUntypedArray: { type: ['array', 'null'] },
        optObject: {
          type: ['object', 'null'],
          properties: { nested: { type: 'boolean' } },
          required: ['nested'],
          additionalProperties: false,
        },
      },
      required: ['requiredField'],
      additionalProperties: false,
    });
  });

  it.concurrent('should attach $schema for draft-07 and draft-2020-12 and throw on unsupported targets', () => {
    const shape = parseObjectShape({ ok: 'boolean' }, 'output');

    expect(shapeToJsonSchema(shape, { target: 'draft-07' }).$schema).toBe('http://json-schema.org/draft-07/schema#');
    expect(shapeToJsonSchema(shape, { target: 'draft-2020-12' }).$schema).toBe(
      'https://json-schema.org/draft/2020-12/schema',
    );
    expect(shapeToJsonSchema(shape, { target: 'openapi-3.0' })).not.toHaveProperty('$schema');
    expect(shapeToJsonSchema(shape)).not.toHaveProperty('$schema');
    expect(() => shapeToJsonSchema(shape, { target: 'draft-04' })).toThrow('Unsupported JSON Schema target "draft-04"');
  });

  it.concurrent('should emit OpenAPI 3.0 nullable: true and items: {} for untyped arrays when target is openapi-3.0', () => {
    const shape = parseObjectShape(
      {
        requiredField: 'string',
        untypedArray: [],
        'optUntypedArray?': [],
        'optString?': { $type: 'string', $description: 'Optional note' },
        'optInt?': 'integer',
        'optEnum?': { $enum: ['a', 'b'] },
        'optArray?': [{ 'nestedOpt?': 'boolean' }],
        'optObject?': { 'inner?': 'number' },
      },
      'output',
    );

    expect(shapeToJsonSchema(shape, { target: 'openapi-3.0' })).toEqual({
      type: 'object',
      properties: {
        requiredField: { type: 'string' },
        untypedArray: { type: 'array', items: {} },
        optUntypedArray: { type: 'array', items: {}, nullable: true },
        optString: { type: 'string', description: 'Optional note', nullable: true },
        optInt: { type: 'integer', nullable: true },
        optEnum: { enum: ['a', 'b', null], nullable: true },
        optArray: {
          type: 'array',
          items: {
            type: 'object',
            properties: { nestedOpt: { type: 'boolean', nullable: true } },
            required: [],
            additionalProperties: false,
          },
          nullable: true,
        },
        optObject: {
          type: 'object',
          properties: { inner: { type: 'number', nullable: true } },
          required: [],
          additionalProperties: false,
          nullable: true,
        },
      },
      required: ['requiredField', 'untypedArray'],
      additionalProperties: false,
    });
  });

  it.concurrent('should include required $nullable fields in required while omitting optional fields across targets', () => {
    const shape = parseObjectShape(
      {
        reqNullable: { $type: 'string', $nullable: true },
        reqNullableEnum: { $enum: ['a', 'b'], $nullable: true },
        reqNullableArray: { $type: [{ $type: 'integer', $nullable: true }], $nullable: true },
        reqNullableObj: { $nullable: true, name: 'string' },
        'optAndNullable?': { $type: 'boolean', $nullable: true },
        'optEnumAndNullable?': { $enum: ['x'], $nullable: true },
      },
      'output',
    );

    expect(shapeToJsonSchema(shape, { target: 'draft-2020-12' })).toEqual({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        reqNullable: { type: ['string', 'null'] },
        reqNullableEnum: { enum: ['a', 'b', null] },
        reqNullableArray: { type: ['array', 'null'], items: { type: ['integer', 'null'] } },
        reqNullableObj: {
          type: ['object', 'null'],
          properties: { name: { type: 'string' } },
          required: ['name'],
          additionalProperties: false,
        },
        optAndNullable: { type: ['boolean', 'null'] },
        optEnumAndNullable: { enum: ['x', null] },
      },
      required: ['reqNullable', 'reqNullableEnum', 'reqNullableArray', 'reqNullableObj'],
      additionalProperties: false,
    });

    expect(shapeToJsonSchema(shape, { target: 'draft-07' }).$schema).toBe('http://json-schema.org/draft-07/schema#');

    expect(shapeToJsonSchema(shape, { target: 'openapi-3.0' })).toEqual({
      type: 'object',
      properties: {
        reqNullable: { type: 'string', nullable: true },
        reqNullableEnum: { enum: ['a', 'b', null], nullable: true },
        reqNullableArray: { type: 'array', items: { type: 'integer', nullable: true }, nullable: true },
        reqNullableObj: {
          type: 'object',
          properties: { name: { type: 'string' } },
          required: ['name'],
          additionalProperties: false,
          nullable: true,
        },
        optAndNullable: { type: 'boolean', nullable: true },
        optEnumAndNullable: { enum: ['x', null], nullable: true },
      },
      required: ['reqNullable', 'reqNullableEnum', 'reqNullableArray', 'reqNullableObj'],
      additionalProperties: false,
    });
  });

  it.concurrent('should return a fresh unaliased object on every call', () => {
    const shape = parseObjectShape(
      {
        severity: { $enum: ['low', 'high'] },
        items: [{ id: 'integer' }],
      },
      'output',
    );

    const first = shapeToJsonSchema(shape);
    const second = shapeToJsonSchema(shape);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.properties).not.toBe(second.properties);
    expect(first.required).not.toBe(second.required);

    (first.required as string[]).push('mutated');
    ((first.properties as Record<string, Record<string, unknown>>).severity.enum as unknown[]).push('critical');
    first.additionalProperties = true;

    expect(second.required).toEqual(['severity', 'items']);
    expect((second.properties as Record<string, Record<string, unknown>>).severity.enum).toEqual(['low', 'high']);
    expect(second.additionalProperties).toBe(false);
  });
});
