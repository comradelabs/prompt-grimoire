import HandlebarsRuntime from 'handlebars/runtime.js';
import { describe, expect, expectTypeOf, it } from 'vitest';

import prompts, {
  helperNames,
  class as keywordExport,
  optional,
  report,
  staticPrompt,
} from './fixtures/report.prompt.yml';

describe('runtime', () => {
  describe('type declarations', () => {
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
  });

  describe('module exports and metadata', () => {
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
    });
  });

  describe('rendering', () => {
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
      const originalIf = (HandlebarsRuntime as unknown as { helpers: Record<string, unknown> }).helpers.if;

      try {
        (HandlebarsRuntime as unknown as { helpers: Record<string, unknown> }).helpers.if = () => 'hijacked';
        expect(optional.render({ label: 'safe' })).toBe('safe');
      } finally {
        (HandlebarsRuntime as unknown as { helpers: Record<string, unknown> }).helpers.if = originalIf;
      }
    });
  });

  describe('runtime input validation', () => {
    function renderUntyped(data: unknown): string {
      return report.render(data as never);
    }

    it('should throw a TypeError with the template name and Zod cause when required fields are missing', () => {
      let thrown: unknown;

      try {
        renderUntyped({});
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(TypeError);
      expect((thrown as TypeError).message).toMatch(/Team Report:[\s\S]*title/);
      expect((thrown as TypeError).cause).toBeDefined();
    });

    it('should reject non-object top-level inputs such as null and primitives', () => {
      expect(() => renderUntyped(null)).toThrow(TypeError);
      expect(() => renderUntyped('not-an-object')).toThrow(TypeError);
      expect(() => renderUntyped(42)).toThrow(TypeError);
    });

    it('should reject invalid array and nested field types before rendering', () => {
      expect(() => renderUntyped({ title: 'ok', teams: {} })).toThrow(/Team Report:[\s\S]*teams/);

      expect(() =>
        renderUntyped({
          title: 'ok',
          teams: [{ name: 'A', members: [{ name: 'Ada', active: 'yes', score: 0 }] }],
        }),
      ).toThrow(/Team Report:[\s\S]*active/);

      expect(() =>
        renderUntyped({
          title: 'ok',
          teams: [{ name: 'A', members: [{ name: 'Ada', active: true, score: '1' }] }],
        }),
      ).toThrow(/Team Report:[\s\S]*score/);

      expect(() =>
        renderUntyped({
          title: 'ok',
          teams: [{ name: 'A', members: [{ name: 'Ada', active: true, score: Number.NaN }] }],
        }),
      ).toThrow(/Team Report:[\s\S]*score/);
    });
  });
});
