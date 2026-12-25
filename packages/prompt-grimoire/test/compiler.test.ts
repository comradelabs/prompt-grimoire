import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import type { CompileResult, PromptDocument } from '@/compiler';
import type { PromptParser } from '@/parsers/parser';

import { compile, PromptCompiler } from '@/compiler';
import { ParserRegistry } from '@/parsers/registry';

import { defineEmptyPromptEntryMock, definePromptDocumentMock, definePromptEntryMock } from './mocks';

function doCompile(source: string | PromptDocument, filename = 'sample.prompt.yml'): CompileResult {
  return compile(typeof source === 'string' ? source : stringify(source), filename);
}

describe('compile', () => {
  describe('Document Parsing', () => {
    it.concurrent('should reject malformed YAML syntax and preserve the filename prefix and cause', () => {
      let thrown: unknown;

      try {
        doCompile('{ invalid yaml');
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).toMatch(/^sample\.prompt\.yml:/);
      expect((thrown as Error).cause).toBeDefined();
    });

    it.concurrent('should reject duplicate top-level YAML keys', () => {
      const source = ['entry: null', 'entry: null'].join('\n');
      expect(() => doCompile(source)).toThrow(/^sample\.prompt\.yml:/);
    });

    it.concurrent('should reject non-object YAML roots (array, null, scalar)', () => {
      expect(() => doCompile('[]')).toThrow(/^sample\.prompt\.yml:/);
      expect(() => doCompile('null')).toThrow(/^sample\.prompt\.yml:/);
      expect(() => doCompile('"just a string"')).toThrow(/^sample\.prompt\.yml:/);
    });

    it.concurrent('should reject an empty YAML document with no named templates', () => {
      expect(() => doCompile('{}')).toThrow('sample.prompt.yml: Expected at least one named template');
    });
  });

  describe('Template Entry Validation', () => {
    it.concurrent('should reject invalid or reserved export names and report the offending key', () => {
      const invalidKey = { 'bad-name': definePromptEntryMock() };
      const defaultKey = { default: definePromptEntryMock() };
      const protoKey = { constructor: definePromptEntryMock() };

      expect(() => doCompile(invalidKey)).toThrow(
        'sample.prompt.yml [bad-name]: Invalid template export name "bad-name"',
      );
      expect(() => doCompile(defaultKey)).toThrow(
        'sample.prompt.yml [default]: Reserved template export name "default"',
      );
      expect(() => doCompile(protoKey)).toThrow(
        'sample.prompt.yml [constructor]: Reserved template export name "constructor"',
      );
    });

    it.concurrent('should reject non-object template entries', () => {
      const doc = { valid: definePromptEntryMock(), broken: null };
      expect(() => doCompile(doc)).toThrow('sample.prompt.yml [broken]:');
    });

    it.concurrent('should default version to 1 when omitted', () => {
      const doc = definePromptDocumentMock({ entry: definePromptEntryMock({ version: undefined }) });

      const result = doCompile(doc);

      expect(result.code).toContain('"version":1');
      expect(result.declaration).toContain('readonly version: 1;');
    });

    it.concurrent('should reject invalid version numbers', () => {
      const zero = definePromptDocumentMock({ entry: definePromptEntryMock({ version: 0 }) });
      const float = definePromptDocumentMock({ entry: definePromptEntryMock({ version: 1.5 }) });
      const nullVersion = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), version: null } });

      expect(() => doCompile(zero)).toThrow('sample.prompt.yml [entry]:');
      expect(() => doCompile(float)).toThrow('sample.prompt.yml [entry]:');
      expect(() => doCompile(nullVersion)).toThrow('sample.prompt.yml [entry]:');
    });

    it.concurrent('should reject empty template names', () => {
      const doc = definePromptDocumentMock({ entry: definePromptEntryMock({ name: '' }) });
      expect(() => doCompile(doc)).toThrow('sample.prompt.yml [entry]:');
    });

    it.concurrent('should reject unknown top-level fields on a template entry', () => {
      const doc = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), typo: true } });
      expect(() => doCompile(doc)).toThrow('sample.prompt.yml [entry]:');
    });

    it.concurrent('should reject non-string template bodies', () => {
      const doc = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), template: null } });
      expect(() => doCompile(doc)).toThrow('sample.prompt.yml [entry]:');
    });

    it.concurrent('should reject non-object variables values', () => {
      const arrayVars = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), variables: [] } });
      const nullVars = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), variables: null } });

      expect(() => doCompile(arrayVars)).toThrow('sample.prompt.yml [entry]:');
      expect(() => doCompile(nullVars)).toThrow('sample.prompt.yml [entry]:');
    });

    it.concurrent('should allow omitting variables for static templates', () => {
      const doc = definePromptDocumentMock({
        entry: definePromptEntryMock({ variables: undefined, template: 'Static prompt text' }),
      });

      const result = doCompile(doc);

      expect(result.declaration).toContain('export type EntryInput = Record<string, never>;');
      expect(result.declaration).toContain('declare const t0: CompiledPrompt<EntryInput> & {');
    });
  });

  describe('Variable Definitions', () => {
    it.concurrent('should accept shared non-cyclic YAML anchors across fields', () => {
      const source = `
entry:
  version: 1
  name: Anchors
  variables:
    author: &person
      name: string
    reviewer: *person
  template: '{{author.name}} -> {{reviewer.name}}'
`;

      const { declaration } = doCompile(source);

      expect(declaration).toContain('author: { name: string }; reviewer: { name: string }');
    });

    it.concurrent('should reject cyclic YAML anchors in variables', () => {
      const source = `
entry:
  version: 1
  name: Cyclic
  variables:
    node: &node
      next: *node
  template: 'ok'
`;

      expect(() => doCompile(source)).toThrow('Circular schema definition at variables.node.next');
    });

    it.concurrent('should reject cyclic YAML anchors inside array shapes', () => {
      const source = `
entry:
  version: 1
  name: CyclicArray
  variables:
    items: &items
      - *items
  template: 'ok'
`;

      expect(() => doCompile(source)).toThrow('Circular schema definition at variables.items[]');
    });

    it.concurrent('should reject unsupported primitive names and null shapes', () => {
      const nullShape = definePromptDocumentMock({ entry: definePromptEntryMock({ variables: { x: null } }) });
      const unknownPrimitive = definePromptDocumentMock({
        entry: definePromptEntryMock({ variables: { rows: [{ id: 'float' }] } }),
      });

      expect(() => doCompile(nullShape)).toThrow('Invalid schema shape at variables.x');
      expect(() => doCompile(unknownPrimitive)).toThrow('Invalid schema shape at variables.rows[].id');
    });

    it.concurrent('should reject array definitions with more than one item shape', () => {
      const doc = definePromptDocumentMock({
        entry: definePromptEntryMock({ variables: { x: ['string', 'number'] } }),
      });

      expect(() => doCompile(doc)).toThrow('Array schema at variables.x must declare at most one item shape');
    });

    it.concurrent('should reject invalid, reserved, and duplicate field names with specific messages', () => {
      const badName = definePromptDocumentMock({
        entry: definePromptEntryMock({ variables: { 'bad-name': 'string' } }),
      });
      const protoName = definePromptDocumentMock({
        entry: definePromptEntryMock({ variables: { constructor: 'boolean' } }),
      });
      const thisName = definePromptDocumentMock({ entry: definePromptEntryMock({ variables: { this: 'string' } }) });
      const duplicate = definePromptDocumentMock({
        entry: definePromptEntryMock({ variables: { x: 'number', 'x?': 'string' } }),
      });

      expect(() => doCompile(badName)).toThrow('Invalid field name "bad-name" at variables.bad-name');
      expect(() => doCompile(protoName)).toThrow('Reserved field name "constructor" at variables.constructor');
      expect(() => doCompile(thisName)).toThrow('Reserved field name "this" at variables.this');
      expect(() => doCompile(duplicate)).toThrow('Duplicate field "x" at variables.x?');
    });
  });

  describe('Template Validation', () => {
    it.concurrent('should accept comments, if/else-if/else, unless, each, parent scopes, and object/array interpolation', () => {
      const doc = definePromptDocumentMock({
        entry: definePromptEntryMock({
          name: 'Full Features',
          variables: {
            title: 'string',
            flag: 'boolean',
            otherFlag: 'boolean',
            meta: { tag: 'string' },
            rows: [{ id: 'number' }],
            items: [],
          },
          template: [
            '{{! comment }}',
            '{{#if flag}}{{title}} {{meta}} {{rows}}{{else if otherFlag}}{{./title}}{{else}}fallback{{/if}}',
            '{{#unless flag}}off{{/unless}}',
            '{{#each rows}}{{../title}}:{{id}}{{else}}{{title}}{{/each}}',
            '{{#each items}}{{this}}{{/each}}',
          ].join('\n'),
        }),
      });

      expect(() => doCompile(doc)).not.toThrow();
    });

    it.concurrent('should allow variables named after disabled Handlebars helpers and this.<helper> for block helpers', () => {
      const doc = definePromptDocumentMock({
        entry: definePromptEntryMock({
          name: 'Helper Collisions',
          variables: { log: 'string', lookup: 'string', with: 'string', if: 'string', each: 'string' },
          template: '{{log}} {{lookup}} {{with}} {{this.if}} {{./each}}',
        }),
      });

      expect(() => doCompile(doc)).not.toThrow();
    });

    it.concurrent('should reject direct bare interpolation of active block helpers (if, unless, each)', () => {
      const doc = definePromptDocumentMock({
        entry: definePromptEntryMock({
          name: 'Bare Block Helper',
          variables: { each: 'string' },
          template: '{{each}}',
        }),
      });

      expect(() => doCompile(doc)).toThrow('Cannot interpolate helper name "each" directly; use "this.each"');
    });

    it.concurrent('should reject undeclared paths across root, primitives, loops, and else branches', () => {
      const invalidArrayField = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{rows.id}}' }) });
      const invalidPrimitiveField = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{title.length}}' }),
      });
      const missingLoopField = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#each rows}}{{missing}}{{/each}}' }),
      });
      const invalidElseField = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#each rows}}{{else}}{{id}}{{/each}}' }),
      });

      expect(() => doCompile(invalidArrayField)).toThrow('Undeclared path: rows.id');
      expect(() => doCompile(invalidPrimitiveField)).toThrow('Undeclared path: title.length');
      expect(() => doCompile(missingLoopField)).toThrow('Undeclared path: missing');
      expect(() => doCompile(invalidElseField)).toThrow('Undeclared path: id');
    });

    it.concurrent('should reject paths that escape the root scope and @data variables', () => {
      const escapedScope = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{../title}}' }) });
      const dataVariable = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{@index}}' }) });

      expect(() => doCompile(escapedScope)).toThrow('Path escapes root scope: ../title');
      expect(() => doCompile(dataVariable)).toThrow('Data variables are not supported: @index');
    });

    it.concurrent('should reject using each on a non-array variable', () => {
      const doc = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#each title}}{{this}}{{/each}}' }),
      });

      expect(() => doCompile(doc)).toThrow('each requires an array');
    });

    it.concurrent('should reject unsupported Handlebars constructs (partials, inline helpers, block params, unknown blocks)', () => {
      const partial = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{> partial}}' }) });
      const inlineHelper = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{custom title}}' }) });
      const unknownBlock = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#with title}}x{{/with}}' }),
      });
      const blockParams = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#each rows as |row|}}{{row}}{{/each}}' }),
      });

      expect(() => doCompile(partial)).toThrow('Unsupported expression: PartialStatement');
      expect(() => doCompile(inlineHelper)).toThrow('Unsupported inline helper');
      expect(() => doCompile(unknownBlock)).toThrow('Unsupported block helper: with');
      expect(() => doCompile(blockParams)).toThrow('Block parameters are not supported');
    });

    it.concurrent('should reject invalid block helper arguments, hash parameters, and non-path arguments', () => {
      const noArgs = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{#if}}x{{/if}}' }) });
      const tooManyArgs = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#if title rows}}x{{/if}}' }),
      });
      const hashParam = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#if title includeZero=true}}x{{/if}}' }),
      });
      const booleanLiteral = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#if true}}x{{/if}}' }),
      });
      const subExpression = definePromptDocumentMock({
        entry: definePromptEntryMock({ template: '{{#if (helper title)}}x{{/if}}' }),
      });

      expect(() => doCompile(noArgs)).toThrow('Block helper "if" requires exactly one argument');
      expect(() => doCompile(tooManyArgs)).toThrow('Block helper "if" requires exactly one argument');
      expect(() => doCompile(hashParam)).toThrow('Block helper "if" does not support hash parameters');
      expect(() => doCompile(booleanLiteral)).toThrow('Unsupported path expression: BooleanLiteral');
      expect(() => doCompile(subExpression)).toThrow('Unsupported path expression: SubExpression');
    });

    it.concurrent('should wrap Handlebars syntax errors with the filename and template key', () => {
      const doc = definePromptDocumentMock({ entry: definePromptEntryMock({ template: '{{#if title}}' }) });

      expect(() => doCompile(doc)).toThrow('sample.prompt.yml [entry]:');
    });
  });

  describe('Code And Declaration Emission', () => {
    it.concurrent('should emit ESM module code with named exports (including JS keywords) and default export', () => {
      const doc = {
        report: definePromptEntryMock({ version: 2, variables: { title: 'string' }, template: '{{title}}' }),
        class: defineEmptyPromptEntryMock({ name: 'Keyword Export', variables: undefined, template: 'ok' }),
      };

      const { code } = doCompile(doc);

      expect(code).toContain("import { createTemplate } from 'prompt-grimoire/runtime';");
      expect(code).toContain('export { t0 as report };');
      expect(code).toContain('export { t1 as class };');
      expect(code).toContain('export default { report: t0, class: t1 };');
    });

    it.concurrent('should emit accurate TypeScript declarations for empty, optional, untyped array, and nested variables', () => {
      const doc = {
        empty: defineEmptyPromptEntryMock(),
        optional: defineEmptyPromptEntryMock({ name: 'Optional', variables: { 'items?': [] } }),
        report: definePromptEntryMock(),
      };

      const { declaration } = doCompile(doc);

      expect(declaration).toContain("import type { CompiledPrompt } from 'prompt-grimoire/runtime';");
      expect(declaration).toContain('export type EmptyInput = Record<string, never>;');
      expect(declaration).toContain('export type OptionalInput = { items?: Array<unknown> | null };');
      expect(declaration).toContain('export type ReportInput = { title: string; rows: Array<{ id: number }> };');
      expect(declaration).toContain('declare const t0: CompiledPrompt<EmptyInput> & {');
      expect(declaration).toContain(
        'declare const prompts: { readonly empty: typeof t0; readonly optional: typeof t1; readonly report: typeof t2 };',
      );
    });

    it.concurrent('should emit structured output types, JSDoc comments, integer, and escaped enum literals in collection mode', () => {
      const doc = {
        code_review: definePromptEntryMock({
          name: 'Code Review',
          variables: {
            limit: 'integer',
            mode: { $enum: ['fast', 'deep'] },
          },
          output: {
            score: { $type: 'integer', $description: 'Review score /* 0..100 */' },
            severity: { $enum: ['low', 'he said "hi"\nnow', 1, true], $description: 'Line 1\nLine 2' },
            'note?': 'string',
          },
          template: '{{mode}} ({{limit}})',
        }),
        plain: defineEmptyPromptEntryMock({ name: 'Plain', template: 'hi' }),
      };

      const { code, declaration } = doCompile(doc);

      expect(code).toContain('"output":');
      expect(declaration).toContain(
        "import type { CompiledPrompt, StructuredCompiledPrompt } from 'prompt-grimoire/runtime';",
      );
      expect(declaration).toContain('export type CodeReviewInput = { limit: number; mode: "fast" | "deep" };');
      expect(declaration).toContain(
        'export type CodeReviewOutput = { /** Review score /* 0..100 *\\/ */ score: number; /**\n * Line 1\n * Line 2\n */ severity: "low" | "he said \\"hi\\"\\nnow" | 1 | true; note?: string | null };',
      );
      expect(declaration).toContain(
        'declare const t0: StructuredCompiledPrompt<CodeReviewInput, CodeReviewOutput> & {',
      );
      expect(declaration).toContain('export type PlainInput = Record<string, never>;');
      expect(declaration).toContain('declare const t1: CompiledPrompt<PlainInput> & {');
    });

    it.concurrent('should reject collection export keys that collide on generated PascalCase type names', () => {
      const samePrefix = {
        code_review: defineEmptyPromptEntryMock({ name: 'First' }),
        codeReview: defineEmptyPromptEntryMock({ name: 'Second' }),
      };
      const collidesWithExport = {
        foo: defineEmptyPromptEntryMock({ name: 'First' }),
        FooInput: defineEmptyPromptEntryMock({ name: 'Second' }),
      };

      expect(() => doCompile(samePrefix)).toThrow(
        'sample.prompt.yml [codeReview]: Generated type name "CodeReviewInput" collides with template "code_review"',
      );
      expect(() => doCompile(collidesWithExport)).toThrow(
        'sample.prompt.yml [foo]: Generated type name "FooInput" collides with template export "FooInput"',
      );
    });

    it.concurrent('should derive valid PascalCase type prefixes for edge-case export keys', () => {
      const doc = {
        _123: defineEmptyPromptEntryMock({ name: 'Numeric' }),
        $bar: defineEmptyPromptEntryMock({ name: 'Dollar' }),
        ___: defineEmptyPromptEntryMock({ name: 'Underscores' }),
        _leading: defineEmptyPromptEntryMock({ name: 'Leading' }),
      };

      const { declaration } = doCompile(doc);

      expect(declaration).toContain('export type _123Input = Record<string, never>;');
      expect(declaration).toContain('export type $barInput = Record<string, never>;');
      expect(declaration).toContain('export type ___Input = Record<string, never>;');
      expect(declaration).toContain('export type LeadingInput = Record<string, never>;');
    });

    it.concurrent('should validate integer, enum, and $nullable variables cleanly in Handlebars templates', () => {
      const valid = definePromptDocumentMock({
        entry: definePromptEntryMock({
          variables: {
            count: 'integer',
            level: { $enum: ['a', 'b'] },
            scores: ['integer'],
            user: { $nullable: true, name: 'string' },
            tags: { $type: ['string'], $nullable: true },
          },
          template:
            '{{#if count}}{{level}}{{#each scores}}{{this}}{{/each}}{{#if user}}{{user.name}}{{/if}}{{#each tags}}{{this}}{{/each}}{{/if}}',
        }),
      });
      const invalidEach = definePromptDocumentMock({
        entry: definePromptEntryMock({
          variables: { count: 'integer' },
          template: '{{#each count}}{{this}}{{/each}}',
        }),
      });
      const invalidField = definePromptDocumentMock({
        entry: definePromptEntryMock({
          variables: { level: { $enum: ['a', 'b'] } },
          template: '{{level.length}}',
        }),
      });

      expect(() => doCompile(valid)).not.toThrow();
      expect(() => doCompile(invalidEach)).toThrow('each requires an array');
      expect(() => doCompile(invalidField)).toThrow('Undeclared path: level.length');
    });

    it.concurrent('should emit $nullable types without duplicating | null on optional fields', () => {
      const doc = {
        strict: definePromptEntryMock({
          name: 'Strict',
          variables: {
            note: { $type: 'string', $nullable: true },
            'optNote?': { $type: 'string', $nullable: true },
          },
          output: {
            reason: { $type: 'string', $nullable: true },
            items: [{ $type: 'integer', $nullable: true }],
            kind: { $enum: ['a', 'b'], $nullable: true },
            meta: { $nullable: true, id: 'string' },
            'both?': { $type: 'boolean', $nullable: true },
          },
          template: '{{note}}',
        }),
      };

      const { declaration } = doCompile(doc);

      expect(declaration).toContain('export type StrictInput = { note: string | null; optNote?: string | null };');
      expect(declaration).toContain(
        'export type StrictOutput = { reason: string | null; items: Array<number | null>; kind: "a" | "b" | null; meta: { id: string } | null; both?: boolean | null };',
      );
      expect(declaration).not.toContain('| null | null');
    });

    it.concurrent('should reject non-object output definitions', () => {
      const arrayOutput = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), output: [] } });
      const nullOutput = definePromptDocumentMock({ entry: { ...definePromptEntryMock(), output: null } });

      expect(() => doCompile(arrayOutput)).toThrow('sample.prompt.yml [entry]:');
      expect(() => doCompile(nullOutput)).toThrow('sample.prompt.yml [entry]:');
    });
  });

  describe('Markdown Format', () => {
    it.concurrent('should compile a Markdown prompt with frontmatter as a default export', () => {
      const source = [
        '---',
        'name: Greeting',
        'version: 2',
        'variables:',
        '  who: string',
        '---',
        '',
        'Hello, {{who}}!',
        '',
      ].join('\n');

      const { code, declaration } = compile(source, 'greeting.prompt.md');

      expect(code).toContain("import { createTemplate } from 'prompt-grimoire/runtime';");
      expect(code).toContain('"name":"Greeting"');
      expect(code).toContain('"version":2');
      expect(code).toContain('export default t0;');
      expect(code).not.toContain('export {');
      expect(declaration).toBe(
        [
          "import type { CompiledPrompt } from 'prompt-grimoire/runtime';",
          'export type Input = { who: string };',
          'declare const t0: CompiledPrompt<Input> & {',
          '  readonly name: "Greeting";',
          '  readonly version: 2;',
          '};',
          'export default t0;',
        ].join('\n'),
      );
    });

    it.concurrent('should compile a Markdown prompt with structured output as StructuredCompiledPrompt', () => {
      const source = [
        '---',
        'name: Classify',
        'version: 1',
        'variables:',
        '  text: string',
        'output:',
        '  sentiment:',
        '    $enum: [positive, negative]',
        '    $description: Sentiment label',
        '  confidence: number',
        '---',
        '',
        'Classify: {{text}}',
      ].join('\n');

      const { code, declaration } = compile(source, 'classify.prompt.md');

      expect(code).toContain('"output":');
      expect(declaration).toBe(
        [
          "import type { StructuredCompiledPrompt } from 'prompt-grimoire/runtime';",
          'export type Input = { text: string };',
          'export type Output = { /** Sentiment label */ sentiment: "positive" | "negative"; confidence: number };',
          'declare const t0: StructuredCompiledPrompt<Input, Output> & {',
          '  readonly name: "Classify";',
          '  readonly version: 1;',
          '};',
          'export default t0;',
        ].join('\n'),
      );
    });

    it.concurrent('should compile a static Markdown prompt with default version 1 and optional data', () => {
      const source = ['---', 'name: Static Guide', '---', '', '# Heading', '', 'Always be concise.', ''].join('\n');

      const { code, declaration } = compile(source, 'static-guide.prompt.md');

      expect(declaration).toContain('readonly name: "Static Guide";');
      expect(declaration).toContain('readonly version: 1;');
      expect(declaration).toContain('export type Input = Record<string, never>;');
      expect(declaration).toContain('declare const t0: CompiledPrompt<Input> & {');
      expect(code).toContain('# Heading\\n\\nAlways be concise.');
    });

    it.concurrent('should preserve horizontal rules in the body after frontmatter', () => {
      const source = ['---', 'name: Rules', '---', 'First section', '', '---', '', 'Second section'].join('\n');

      const { code } = compile(source, 'rules.prompt.md');

      expect(code).toContain('First section\\n\\n---\\n\\nSecond section');
    });

    it.concurrent('should strip UTF-8 BOM, normalize CRLF, and trim outer body whitespace', () => {
      const source = '\uFEFF---\r\nname: BomTest\r\n---\r\n\r\n  Indented line\r\nSecond line\r\n\r\n';

      const { code } = compile(source, 'bom.prompt.md');

      expect(code).toContain('Indented line\\nSecond line');
      expect(code).not.toContain('\\r');
    });

    it.concurrent('should allow closing frontmatter fence at EOF with trailing spaces', () => {
      const closingAtEof = compile('---\nname: EmptyBody\n---   ', 'eof.prompt.md');

      expect(closingAtEof.declaration).toContain('readonly name: "EmptyBody";');
    });

    it.concurrent('should support escaped braces and variable interpolation inside Markdown code blocks', () => {
      const source = [
        '---',
        'name: Code Snippet',
        'variables:',
        '  lang: string',
        '---',
        '```{{lang}}',
        'const x = "\\{{literal}}";',
        '```',
      ].join('\n');

      expect(() => compile(source, 'code.prompt.md')).not.toThrow();
    });

    it.concurrent('should reject missing, unclosed, invalid, or non-object YAML frontmatter', () => {
      expect(() => compile('Plain markdown without frontmatter', 'missing.prompt.md')).toThrow(
        'missing.prompt.md: Missing YAML frontmatter',
      );
      expect(() => compile('---\nname: Broken', 'a.prompt.md')).toThrow('a.prompt.md: Unclosed YAML frontmatter');
      expect(() => compile('---', 'b.prompt.md')).toThrow('b.prompt.md: Unclosed YAML frontmatter');
      expect(() => compile('---\n{ invalid\n---\nbody', 'c.prompt.md')).toThrow(/^c\.prompt\.md:/);
      expect(() => compile('---\n- item\n---\nbody', 'd.prompt.md')).toThrow(
        'd.prompt.md: YAML frontmatter must be a mapping object',
      );
      expect(() => compile('---\n"scalar"\n---\nbody', 'e.prompt.md')).toThrow(
        'e.prompt.md: YAML frontmatter must be a mapping object',
      );
    });

    it.concurrent('should reject missing name, template key, unknown keys, and invalid field values in frontmatter', () => {
      const missingName = '---\nversion: 1\n---\nbody';
      const emptyFrontmatter = '---\n---\nbody';
      const commentOnly = '---\n# comment only\n---\nbody';
      const duplicateKey = '---\nname: First\nname: Second\n---\nbody';
      const withTemplate = '---\nname: Bad\ntemplate: inline\n---\nbody';
      const unknownKey = '---\nname: Bad\nvariable:\n  who: string\n---\nbody';
      const emptyName = '---\nname: ""\n---\nbody';
      const nullName = '---\nname:\n---\nbody';
      const badVersion = '---\nname: Bad\nversion: 0\n---\nbody';
      const badVariables = '---\nname: Bad\nvariables: []\n---\nbody';

      expect(() => compile(missingName, 'missing-name.prompt.md')).toThrow(/^missing-name\.prompt\.md:/);
      expect(() => compile(emptyFrontmatter, 'empty.prompt.md')).toThrow(/^empty\.prompt\.md:/);
      expect(() => compile(commentOnly, 'comment.prompt.md')).toThrow(/^comment\.prompt\.md:/);
      expect(() => compile(duplicateKey, 'dup.prompt.md')).toThrow(/^dup\.prompt\.md:/);
      expect(() => compile(withTemplate, 'a.prompt.md')).toThrow(
        'a.prompt.md: Frontmatter must not define "template"; use the Markdown body instead',
      );
      expect(() => compile(unknownKey, 'b.prompt.md')).toThrow(/^b\.prompt\.md:/);
      expect(() => compile(emptyName, 'c.prompt.md')).toThrow(/^c\.prompt\.md:/);
      expect(() => compile(nullName, 'd.prompt.md')).toThrow(/^d\.prompt\.md:/);
      expect(() => compile(badVersion, 'e.prompt.md')).toThrow(/^e\.prompt\.md:/);
      expect(() => compile(badVariables, 'f.prompt.md')).toThrow(/^f\.prompt\.md:/);
    });

    it.concurrent('should reject undeclared Handlebars paths and cyclic YAML anchors in Markdown prompts', () => {
      const undeclared = '---\nname: BadBody\n---\nHello {{missing}}';
      const cyclic = ['---', 'name: Cyclic', 'variables:', '  node: &node', '    next: *node', '---', 'Hello'].join(
        '\n',
      );

      expect(() => compile(undeclared, 'bad.prompt.md')).toThrow('bad.prompt.md: Undeclared path: missing');
      expect(() => compile(cyclic, 'cyclic.prompt.md')).toThrow(
        'cyclic.prompt.md: Circular schema definition at variables.node.next',
      );
    });
  });

  describe('Parser Registry', () => {
    class StubParser implements PromptParser {
      readonly id: string;
      readonly extensions: readonly string[];

      constructor(id: string, extensions: readonly string[]) {
        this.id = id;
        this.extensions = extensions;
      }

      parse(): { readonly mode: 'single'; readonly entry: Record<string, unknown> } {
        return { mode: 'single', entry: { name: this.id, template: this.id } };
      }
    }

    it.concurrent('should reject unsupported file extensions', () => {
      expect(() => compile('hello', 'sample.prompt.txt')).toThrow('sample.prompt.txt: Unsupported prompt format');
    });

    it.concurrent('should resolve bare extensions case-insensitively and delegate via PromptCompiler', () => {
      const parser = new StubParser('custom', ['.txt']);
      const registry = new ParserRegistry([parser]);
      const compiler = new PromptCompiler(registry);

      expect(registry.resolve('GUIDE.PROMPT.TXT')).toBe(parser);
      expect(registry.resolve('notes.txt')).toBe(parser);
      expect(compiler.compile('', 'GUIDE.PROMPT.TXT').declaration).toContain('readonly name: "custom";');
      expect(compile('', 'notes.txt', registry).declaration).toContain('readonly name: "custom";');
    });

    it.concurrent('should reject empty, compound, malformed, and duplicate extensions', () => {
      const mdParser = new StubParser('md', ['.md']);

      expect(() => new ParserRegistry([new StubParser('empty', [])])).toThrow('must declare at least one extension');
      expect(() => new ParserRegistry([new StubParser('bad', ['md'])])).toThrow('Invalid parser extension "md"');
      expect(() => new ParserRegistry([new StubParser('compound', ['.prompt.md'])])).toThrow(
        'Invalid parser extension ".prompt.md"',
      );
      expect(() => new ParserRegistry([mdParser, new StubParser('dup', ['.MD'])])).toThrow(
        'Duplicate parser extension ".MD"',
      );
    });
  });
});
