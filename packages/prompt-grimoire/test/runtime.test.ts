import HandlebarsRuntime from 'handlebars/runtime.js';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import type {
  CompiledPrompt,
  InferInput,
  InferOutput,
  OutputParseResult,
  OutputSchema,
  StructuredCompiledPrompt,
} from '@/generator';

import classify, { type Input as ClassifyInput, type Output as ClassifyOutput } from './fixtures/classify.prompt.md';
import prompts, {
  code_review,
  type CodeReviewInput,
  type CodeReviewOutput,
  helperNames,
  class as keywordExport,
  optional,
  report,
  type ReportInput,
  staticPrompt,
} from './fixtures/report.prompt.yml';
import review from './fixtures/review.prompt.md';
import staticMarkdown from './fixtures/static.prompt.md';

interface StandardSchemaV1Like<TInput = unknown, TOutput = TInput> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) =>
      | { readonly value: TOutput; readonly issues?: undefined }
      | {
          readonly issues: ReadonlyArray<{
            readonly message: string;
            readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
          }>;
        };
    readonly types?: { readonly input: TInput; readonly output: TOutput } | undefined;
  };
}

interface StandardJSONSchemaV1Like<TInput = unknown, TOutput = TInput> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly jsonSchema: {
      readonly input: (options: {
        readonly target: 'draft-2020-12' | 'draft-07' | 'openapi-3.0' | ({} & string);
        readonly libraryOptions?: Record<string, unknown> | undefined;
      }) => Record<string, unknown>;
      readonly output: (options: {
        readonly target: 'draft-2020-12' | 'draft-07' | 'openapi-3.0' | ({} & string);
        readonly libraryOptions?: Record<string, unknown> | undefined;
      }) => Record<string, unknown>;
    };
    readonly types?: { readonly input: TInput; readonly output: TOutput } | undefined;
  };
}

describe('Runtime', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Type Declarations', () => {
    it('should infer required nested variable types from YAML', () => {
      expectTypeOf(report.render).parameters.toEqualTypeOf<
        [
          data: {
            title: string;
            teams: {
              name: string;
              members: { name: string; active: boolean; score: number }[];
            }[];
          },
        ]
      >();
    });

    it('should infer optional data parameters when all fields are optional or omitted', () => {
      expectTypeOf(optional.render).parameters.toEqualTypeOf<
        [data?: { label?: string | null; list?: unknown[] | null }]
      >();
      expectTypeOf(staticPrompt.render).parameters.toEqualTypeOf<[data?: Record<string, never>]>();
    });

    it('should infer default export parameter types for Markdown prompts', () => {
      expectTypeOf(review.render).parameters.toEqualTypeOf<
        [data: { language: string; files: { path: string }[]; note?: string | null }]
      >();
      expectTypeOf(staticMarkdown.render).parameters.toEqualTypeOf<[data?: Record<string, never>]>();
    });

    it('should export Input/Output types, InferInput/InferOutput, and satisfy Standard Schema + JSON Schema v1', () => {
      expectTypeOf<InferInput<typeof report>>().toEqualTypeOf<ReportInput>();
      expectTypeOf<InferOutput<typeof report>>().toEqualTypeOf<never>();
      expectTypeOf<InferInput<typeof classify>>().toEqualTypeOf<ClassifyInput>();
      expectTypeOf<InferOutput<typeof classify>>().toEqualTypeOf<ClassifyOutput>();
      expectTypeOf<InferInput<typeof code_review>>().toEqualTypeOf<CodeReviewInput>();
      expectTypeOf<InferOutput<typeof code_review>>().toEqualTypeOf<CodeReviewOutput>();

      expectTypeOf(report).toExtend<CompiledPrompt<ReportInput>>();
      expectTypeOf(classify).toExtend<StructuredCompiledPrompt<ClassifyInput, ClassifyOutput>>();
      expectTypeOf(code_review).toExtend<StructuredCompiledPrompt<CodeReviewInput, CodeReviewOutput>>();
      expectTypeOf(classify.outputSchema).toExtend<OutputSchema<ClassifyOutput>>();
      expectTypeOf(classify.outputSchema.safeParse).returns.toEqualTypeOf<OutputParseResult<ClassifyOutput>>();

      expectTypeOf(classify.outputSchema).toExtend<
        StandardSchemaV1Like<unknown, ClassifyOutput> & StandardJSONSchemaV1Like<unknown, ClassifyOutput>
      >();
    });
  });

  describe('Module Exports And Metadata', () => {
    it('should export the same prompt instances by name and through the default export', () => {
      expect(prompts.report).toBe(report);
      expect(prompts.optional).toBe(optional);
      expect(prompts.staticPrompt).toBe(staticPrompt);
      expect(prompts.class).toBe(keywordExport);
    });

    it('should expose name and version metadata on each prompt', () => {
      expect(report.name).toBe('Team Report');
      expect(report.version).toBe(2);
      expect(keywordExport.name).toBe('Reserved Export');
      expect(keywordExport.version).toBe(1);
      expect(staticPrompt.version).toBe(1);
      expect(review.name).toBe('Code Review');
      expect(review.version).toBe(2);
      expect(staticMarkdown.name).toBe('Static Markdown');
      expect(staticMarkdown.version).toBe(1);
    });
  });

  describe('Rendering', () => {
    it('should render nested loops with parent scopes, unless blocks, comments, and unescaped text', () => {
      const output = report.render({
        title: '<R&D>',
        teams: [
          {
            name: 'A',
            members: [
              { name: 'Ada', active: false, score: 0 },
              { name: 'Bob', active: true, score: 2 },
            ],
          },
          { name: 'B', members: [] },
        ],
      });

      expect(output).toBe(['inactive:<R&D>/A/Ada=0;', '<R&D>/A/Bob=2;', 'empty B;', ''].join('\n'));
    });

    it('should render the outer else branch when the top-level list is empty', () => {
      const output = report.render({ title: 'root', teams: [] });

      expect(output).toBe('no teams: root\n');
    });

    it('should support omitted, null, and populated optional fields and untyped arrays', () => {
      expect(optional.render()).toBe('none');
      expect(optional.render({ label: null, list: null })).toBe('none');
      expect(optional.render({ label: '  raw  ', list: [0, false, 'x'] })).toBe('  raw  :0:false:x');
    });

    it('should render static prompts with omitted variables', () => {
      expect(staticPrompt.render()).toBe('Hello, world!');
      expect(staticMarkdown.render()).toBe('Always answer concisely.');
    });

    it('should render prompts exported under JS reserved keywords', () => {
      expect(keywordExport.render({ value: 'reserved-ok' })).toBe('reserved-ok');
    });

    it('should render variables named like Handlebars helpers and allow object/array interpolation', () => {
      const output = helperNames.render({
        log: 'audit-entry',
        lookup: 'key-1',
        with: 'context',
        each: 'item',
        meta: { tag: 'v1' },
        tags: ['a', 'b'],
      });

      expect(output).toBe('audit-entry|key-1|context|item|[object Object]|a,b');
    });

    it('should stay isolated from mutations to the global Handlebars runtime', () => {
      const helpers = (HandlebarsRuntime as unknown as { helpers: { if: () => string } }).helpers;
      vi.spyOn(helpers, 'if').mockImplementation(() => 'hijacked');
      expect(optional.render({ label: 'safe' })).toBe('safe');
    });

    it('should render Markdown prompts with frontmatter variables, horizontal rules, and escaped braces', () => {
      const output = review.render({
        language: 'TypeScript',
        files: [{ path: 'src/a.ts' }, { path: 'src/b.ts' }],
        note: 'Focus on edge cases',
      });

      expect(output).toBe(
        [
          '# TypeScript Review',
          '',
          '- `src/a.ts`',
          '- `src/b.ts`',
          'Note: Focus on edge cases',
          '---',
          '',
          '```ts',
          'const raw = "{{literal}}";',
          '```',
        ].join('\n'),
      );
    });
  });

  describe('Input Validation', () => {
    it('should throw a TypeError with the template name and Zod cause when required fields are missing', () => {
      let thrown: unknown;

      try {
        report.render({} as never);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(TypeError);
      expect((thrown as TypeError).message).toMatch(/Team Report:[\s\S]*title/);
      expect((thrown as TypeError).cause).toBeDefined();
    });

    it('should reject non-object top-level inputs such as null and primitives', () => {
      expect(() => report.render(null as never)).toThrow(TypeError);
      expect(() => report.render('not-an-object' as never)).toThrow(TypeError);
      expect(() => report.render(42 as never)).toThrow(TypeError);
    });

    it('should reject invalid array and nested field types before rendering', () => {
      expect(() => report.render({ title: 'ok', teams: {} } as never)).toThrow(/Team Report:[\s\S]*teams/);

      expect(() =>
        report.render({
          title: 'ok',
          teams: [{ name: 'A', members: [{ name: 'Ada', active: 'yes', score: 0 }] }],
        } as never),
      ).toThrow(/Team Report:[\s\S]*active/);

      expect(() =>
        report.render({
          title: 'ok',
          teams: [{ name: 'A', members: [{ name: 'Ada', active: true, score: '1' }] }],
        } as never),
      ).toThrow(/Team Report:[\s\S]*score/);

      expect(() =>
        report.render({
          title: 'ok',
          teams: [{ name: 'A', members: [{ name: 'Ada', active: true, score: Number.NaN }] }],
        } as never),
      ).toThrow(/Team Report:[\s\S]*score/);
    });

    it('should validate Markdown prompt inputs at runtime with Zod', () => {
      expect(() => review.render({ language: 'TypeScript', files: 'bad' } as never)).toThrow(
        /Code Review:[\s\S]*files/,
      );
    });

    it('should validate integer, enum, and required $nullable variables at runtime', () => {
      expect(classify.render({ text: 'Billing issue', channel: 'email', maxTags: 3, customerNote: null })).toContain(
        'email',
      );
      expect(classify.render({ text: 'Billing issue', channel: 'email', customerNote: 'VIP' })).toContain(
        'Customer note: VIP',
      );
      expect(() =>
        classify.render({ text: 'Billing issue', channel: 'email', customerNote: undefined } as never),
      ).toThrow(TypeError);
      expect(() =>
        classify.render({ text: 'Billing issue', channel: 'email', maxTags: 1.5, customerNote: null }),
      ).toThrow(TypeError);
      expect(() => classify.render({ text: 'Billing issue', channel: 'sms' as never, customerNote: null })).toThrow(
        TypeError,
      );
    });
  });

  describe('Structured Output Schema', () => {
    it('should omit outputSchema when output is not defined', () => {
      expect('outputSchema' in report).toBe(false);
      expect('outputSchema' in review).toBe(false);
      expect('outputSchema' in staticMarkdown).toBe(false);
    });

    it('should expose jsonSchema for structured Markdown and YAML prompts', () => {
      expect(classify.outputSchema.jsonSchema).toEqual({
        type: 'object',
        description: 'Ticket classification result',
        properties: {
          sentiment: { enum: ['positive', 'neutral', 'negative'], description: 'Detected customer sentiment' },
          priority: { type: 'integer', description: 'Priority from 1 to 5' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Assigned topic tags' },
          assignee: { type: ['string', 'null'], description: 'Assigned agent or null if unassigned' },
          escalation: {
            type: ['object', 'null'],
            description: 'Optional escalation details',
            properties: {
              reason: { type: 'string' },
              level: { enum: [1, 2, 3] },
            },
            required: ['reason', 'level'],
            additionalProperties: false,
          },
          escalated: { type: ['boolean', 'null'] },
        },
        required: ['sentiment', 'priority', 'tags', 'assignee'],
        additionalProperties: false,
      });

      expect(code_review.outputSchema.jsonSchema).toMatchObject({
        type: 'object',
        required: ['approved', 'score', 'severity'],
        additionalProperties: false,
      });
    });

    it('should return a fresh clone on each read of outputSchema.jsonSchema', () => {
      const first = classify.outputSchema.jsonSchema as Record<string, unknown>;
      first.additionalProperties = true;
      (first.required as string[]).push('corrupted');

      const second = classify.outputSchema.jsonSchema;
      expect(second).not.toBe(first);
      expect(second.additionalProperties).toBe(false);
      expect(second.required).toEqual(['sentiment', 'priority', 'tags', 'assignee']);
    });

    it('should validate output via parse and safeParse and throw TypeError with cause on failure', () => {
      const valid = {
        sentiment: 'negative' as const,
        priority: 1,
        tags: ['billing'],
        assignee: null,
        escalation: { reason: 'VIP account', level: 2 as const },
        escalated: true,
      };

      expect(classify.outputSchema.parse(valid)).toEqual(valid);
      expect(classify.outputSchema.safeParse(valid)).toEqual({ success: true, data: valid });
      expect(classify.outputSchema.safeParse({ sentiment: 'negative', priority: 1, tags: ['billing'] }).success).toBe(
        false,
      );

      let thrown: unknown;
      try {
        classify.outputSchema.parse({ sentiment: 'negative', priority: 1.5, tags: ['billing'], assignee: null });
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(TypeError);
      expect((thrown as TypeError).message).toMatch(/Classify Ticket:/);
      expect((thrown as TypeError).cause).toBeDefined();

      const failed = classify.outputSchema.safeParse({
        sentiment: 'unknown',
        priority: 2,
        tags: [],
        assignee: 'alice',
      });
      expect(failed.success).toBe(false);
      if (!failed.success) {
        expect(failed.error).toBeInstanceOf(TypeError);
        expect(failed.error.cause).toBeDefined();
      }
    });

    it('should implement Standard Schema v1 and Standard JSON Schema v1 with fresh clones', () => {
      const standard = classify.outputSchema['~standard'];

      expect(standard.version).toBe(1);
      expect(standard.vendor).toBe('prompt-grimoire');

      const validResult = standard.validate({
        sentiment: 'positive',
        priority: 3,
        tags: ['thanks'],
        assignee: null,
      });
      expect(validResult).toEqual({
        value: { sentiment: 'positive', priority: 3, tags: ['thanks'], assignee: null },
      });

      const missingNullable = standard.validate({ sentiment: 'positive', priority: 3, tags: ['thanks'] });
      expect(missingNullable.issues).toBeDefined();
      expect(missingNullable.issues?.[0]?.path).toEqual(['assignee']);

      const invalidResult = standard.validate({
        sentiment: 'positive',
        priority: 3,
        tags: ['thanks'],
        assignee: null,
        escalation: { reason: 'test', level: 99 },
      });
      expect(invalidResult.issues).toBeDefined();
      expect(invalidResult.issues?.[0]?.path).toEqual(['escalation', 'level']);

      const draft07 = standard.jsonSchema.input({ target: 'draft-07' });
      const draft2020 = standard.jsonSchema.output({ target: 'draft-2020-12' });

      expect(draft07.$schema).toBe('http://json-schema.org/draft-07/schema#');
      expect(draft2020.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(draft07).not.toBe(classify.outputSchema.jsonSchema);
      expect(draft07).not.toBe(draft2020);

      draft07.additionalProperties = true;
      (draft07.required as string[]).push('injected');

      const fresh = standard.jsonSchema.input({ target: 'draft-07' });
      expect(fresh.additionalProperties).toBe(false);
      expect(fresh.required).toEqual(['sentiment', 'priority', 'tags', 'assignee']);
      expect(classify.outputSchema.jsonSchema.additionalProperties).toBe(false);

      expect(() => standard.jsonSchema.input({ target: 'draft-04' })).toThrow(
        'Unsupported JSON Schema target "draft-04"',
      );
      expect(() => standard.jsonSchema.output({ target: 'draft-04' })).toThrow(
        'Unsupported JSON Schema target "draft-04"',
      );
    });
  });
});
