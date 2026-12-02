import { describe, expect, it } from 'vitest';

import { compile } from '@/compiler';

const FILENAME = 'sample.prompt.yml';

function buildYaml(
  overrides: {
    key?: string;
    version?: string;
    name?: string;
    variables?: string | null;
    template?: string;
    extra?: string;
  } = {},
): string {
  const key = overrides.key ?? 'entry';
  const lines = [`${key}:`, `  version: ${overrides.version ?? '1'}`, `  name: ${overrides.name ?? 'Report'}`];

  if (overrides.variables !== null) {
    lines.push(
      overrides.variables ?? ['  variables:', '    title: string', '    rows:', '      - id: number'].join('\n'),
    );
  }

  lines.push(`  template: ${overrides.template ?? "'{{title}}'"}`);

  if (overrides.extra) {
    lines.push(overrides.extra);
  }

  return lines.join('\n');
}

describe('compiler', () => {
  describe('document parsing', () => {
    it('should reject malformed YAML syntax and preserve the filename prefix and cause', () => {
      let thrown: unknown;

      try {
        compile('{ invalid yaml', FILENAME);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message).toMatch(/^sample\.prompt\.yml:/);
      expect((thrown as Error).cause).toBeDefined();
    });

    it('should reject duplicate top-level YAML keys', () => {
      const source = ['entry: null', 'entry: null'].join('\n');
      expect(() => compile(source, FILENAME)).toThrow(/^sample\.prompt\.yml:/);
    });

    it('should reject non-object YAML roots (array, null, scalar)', () => {
      expect(() => compile('[]', FILENAME)).toThrow(/^sample\.prompt\.yml:/);
      expect(() => compile('null', FILENAME)).toThrow(/^sample\.prompt\.yml:/);
      expect(() => compile('"just a string"', FILENAME)).toThrow(/^sample\.prompt\.yml:/);
    });

    it('should reject an empty YAML document with no named templates', () => {
      expect(() => compile('{}', FILENAME)).toThrow('sample.prompt.yml: Expected at least one named template');
    });
  });

  describe('template entry validation', () => {
    it('should reject invalid or reserved export names and report the offending key', () => {
      expect(() => compile(buildYaml({ key: 'bad-name' }), FILENAME)).toThrow(
        'sample.prompt.yml [bad-name]: Invalid template export name "bad-name"',
      );

      expect(() => compile(buildYaml({ key: 'default' }), FILENAME)).toThrow(
        'sample.prompt.yml [default]: Reserved template export name "default"',
      );

      expect(() => compile(buildYaml({ key: 'constructor' }), FILENAME)).toThrow(
        'sample.prompt.yml [constructor]: Reserved template export name "constructor"',
      );
    });

    it('should reject non-object template entries', () => {
      const source = [buildYaml({ key: 'valid' }), 'broken: null'].join('\n');

      expect(() => compile(source, FILENAME)).toThrow('sample.prompt.yml [broken]:');
    });

    it('should reject invalid version numbers', () => {
      expect(() => compile(buildYaml({ version: '0' }), FILENAME)).toThrow('sample.prompt.yml [entry]:');
      expect(() => compile(buildYaml({ version: '1.5' }), FILENAME)).toThrow('sample.prompt.yml [entry]:');
    });

    it('should reject empty template names', () => {
      expect(() => compile(buildYaml({ name: '""' }), FILENAME)).toThrow('sample.prompt.yml [entry]:');
    });

    it('should reject unknown top-level fields on a template entry', () => {
      expect(() => compile(buildYaml({ extra: '  typo: true' }), FILENAME)).toThrow('sample.prompt.yml [entry]:');
    });

    it('should reject non-string template bodies', () => {
      expect(() => compile(buildYaml({ template: 'null' }), FILENAME)).toThrow('sample.prompt.yml [entry]:');
    });

    it('should reject non-object variables values', () => {
      expect(() => compile(buildYaml({ variables: '  variables: []' }), FILENAME)).toThrow(
        'sample.prompt.yml [entry]:',
      );
      expect(() => compile(buildYaml({ variables: '  variables: null' }), FILENAME)).toThrow(
        'sample.prompt.yml [entry]:',
      );
    });

    it('should allow omitting variables for static templates', () => {
      const source = buildYaml({
        variables: null,
        template: "'Static prompt text'",
      });

      const result = compile(source, FILENAME);

      expect(result.declaration).toContain('render(data?: Record<string, never>): string;');
    });
  });

  describe('variable definitions', () => {
    it('should accept shared non-cyclic YAML anchors across fields', () => {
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

      const { declaration } = compile(source, FILENAME);

      expect(declaration).toContain('author: { name: string }; reviewer: { name: string }');
    });

    it('should reject cyclic YAML anchors in variables', () => {
      const source = `
entry:
  version: 1
  name: Cyclic
  variables:
    node: &node
      next: *node
  template: 'ok'
`;

      expect(() => compile(source, FILENAME)).toThrow('Circular variable definition at variables.node.next');
    });

    it('should reject cyclic YAML anchors inside array shapes', () => {
      const source = `
entry:
  version: 1
  name: CyclicArray
  variables:
    items: &items
      - *items
  template: 'ok'
`;

      expect(() => compile(source, FILENAME)).toThrow('Circular variable definition at variables.items[]');
    });

    it('should reject unsupported primitive names and null shapes', () => {
      const nullShape = buildYaml({ variables: '  variables:\n    x: null' });
      expect(() => compile(nullShape, FILENAME)).toThrow('Invalid variable shape at variables.x');

      const unknownPrimitive = buildYaml({
        variables: '  variables:\n    rows:\n      - id: integer',
      });
      expect(() => compile(unknownPrimitive, FILENAME)).toThrow('Invalid variable shape at variables.rows[].id');
    });

    it('should reject array definitions with more than one item shape', () => {
      const source = buildYaml({
        variables: '  variables:\n    x: [string, number]',
      });

      expect(() => compile(source, FILENAME)).toThrow(
        'Array variable at variables.x must declare at most one item shape',
      );
    });

    it('should reject invalid, reserved, and duplicate field names with specific messages', () => {
      const badName = buildYaml({
        variables: '  variables:\n    bad-name: string',
      });
      expect(() => compile(badName, FILENAME)).toThrow('Invalid field name "bad-name" at variables.bad-name');

      const protoName = buildYaml({
        variables: '  variables:\n    constructor: boolean',
      });
      expect(() => compile(protoName, FILENAME)).toThrow('Reserved field name "constructor" at variables.constructor');

      const thisName = buildYaml({
        variables: '  variables:\n    this: string',
      });
      expect(() => compile(thisName, FILENAME)).toThrow('Reserved field name "this" at variables.this');

      const duplicate = buildYaml({
        variables: '  variables:\n    x: number\n    x?: string',
      });
      expect(() => compile(duplicate, FILENAME)).toThrow('Duplicate field "x" at variables.x?');
    });
  });

  describe('template validation', () => {
    it('should accept comments, if/else-if/else, unless, each, parent scopes, and object/array interpolation', () => {
      const source = `
entry:
  version: 1
  name: Full Features
  variables:
    title: string
    flag: boolean
    otherFlag: boolean
    meta:
      tag: string
    rows:
      - id: number
    items: []
  template: |-
    {{! comment }}
    {{#if flag}}
      {{title}} {{meta}} {{rows}}
    {{else if otherFlag}}
      {{./title}}
    {{else}}
      fallback
    {{/if}}
    {{#unless flag}}off{{/unless}}
    {{#each rows}}{{../title}}:{{id}}{{else}}{{title}}{{/each}}
    {{#each items}}{{this}}{{/each}}
`;

      expect(() => compile(source, FILENAME)).not.toThrow();
    });

    it('should allow variables named after disabled Handlebars helpers and this.<helper> for block helpers', () => {
      const source = `
entry:
  version: 1
  name: Helper Collisions
  variables:
    log: string
    lookup: string
    with: string
    if: string
    each: string
  template: '{{log}} {{lookup}} {{with}} {{this.if}} {{./each}}'
`;

      expect(() => compile(source, FILENAME)).not.toThrow();
    });

    it('should reject direct bare interpolation of active block helpers (if, unless, each)', () => {
      const source = `
entry:
  version: 1
  name: Bare Block Helper
  variables:
    each: string
  template: '{{each}}'
`;

      expect(() => compile(source, FILENAME)).toThrow(
        'Cannot interpolate helper name "each" directly; use "this.each"',
      );
    });

    it('should reject undeclared paths across root, primitives, loops, and else branches', () => {
      expect(() => compile(buildYaml({ template: "'{{rows.id}}'" }), FILENAME)).toThrow('Undeclared path: rows.id');

      expect(() => compile(buildYaml({ template: "'{{title.length}}'" }), FILENAME)).toThrow(
        'Undeclared path: title.length',
      );

      expect(() => compile(buildYaml({ template: "'{{#each rows}}{{missing}}{{/each}}'" }), FILENAME)).toThrow(
        'Undeclared path: missing',
      );

      expect(() => compile(buildYaml({ template: "'{{#each rows}}{{else}}{{id}}{{/each}}'" }), FILENAME)).toThrow(
        'Undeclared path: id',
      );
    });

    it('should reject paths that escape the root scope and @data variables', () => {
      expect(() => compile(buildYaml({ template: "'{{../title}}'" }), FILENAME)).toThrow(
        'Path escapes root scope: ../title',
      );

      expect(() => compile(buildYaml({ template: "'{{@index}}'" }), FILENAME)).toThrow(
        'Data variables are not supported: @index',
      );
    });

    it('should reject using each on a non-array variable', () => {
      expect(() => compile(buildYaml({ template: "'{{#each title}}{{this}}{{/each}}'" }), FILENAME)).toThrow(
        'each requires an array',
      );
    });

    it('should reject unsupported Handlebars constructs (partials, inline helpers, block params, unknown blocks)', () => {
      expect(() => compile(buildYaml({ template: "'{{> partial}}'" }), FILENAME)).toThrow(
        'Unsupported expression: PartialStatement',
      );

      expect(() => compile(buildYaml({ template: "'{{custom title}}'" }), FILENAME)).toThrow(
        'Unsupported inline helper',
      );

      expect(() => compile(buildYaml({ template: "'{{#with title}}x{{/with}}'" }), FILENAME)).toThrow(
        'Unsupported block helper: with',
      );

      expect(() => compile(buildYaml({ template: "'{{#each rows as |row|}}{{row}}{{/each}}'" }), FILENAME)).toThrow(
        'Block parameters are not supported',
      );
    });

    it('should reject invalid block helper arguments, hash parameters, and non-path arguments', () => {
      expect(() => compile(buildYaml({ template: "'{{#if}}x{{/if}}'" }), FILENAME)).toThrow(
        'Block helper "if" requires exactly one argument',
      );

      expect(() => compile(buildYaml({ template: "'{{#if title rows}}x{{/if}}'" }), FILENAME)).toThrow(
        'Block helper "if" requires exactly one argument',
      );

      expect(() => compile(buildYaml({ template: "'{{#if title includeZero=true}}x{{/if}}'" }), FILENAME)).toThrow(
        'Block helper "if" does not support hash parameters',
      );

      expect(() => compile(buildYaml({ template: "'{{#if true}}x{{/if}}'" }), FILENAME)).toThrow(
        'Unsupported path expression: BooleanLiteral',
      );

      expect(() => compile(buildYaml({ template: "'{{#if (helper title)}}x{{/if}}'" }), FILENAME)).toThrow(
        'Unsupported path expression: SubExpression',
      );
    });

    it('should wrap Handlebars syntax errors with the filename and template key', () => {
      expect(() => compile(buildYaml({ template: "'{{#if title}}'" }), FILENAME)).toThrow('sample.prompt.yml [entry]:');
    });
  });

  describe('code and declaration emission', () => {
    it('should emit ESM module code with named exports (including JS keywords) and default export', () => {
      const source = `
report:
  version: 2
  name: Report
  variables:
    title: string
  template: '{{title}}'
class:
  version: 1
  name: Keyword Export
  template: 'ok'
`;

      const { code } = compile(source, FILENAME);

      expect(code).toContain("import { createTemplate } from 'prompt-grimoire/runtime';");
      expect(code).toContain('export { t0 as report };');
      expect(code).toContain('export { t1 as class };');
      expect(code).toContain('export default { report: t0, class: t1 };');
    });

    it('should emit accurate TypeScript declarations for empty, optional, untyped array, and nested variables', () => {
      const source = `
empty:
  version: 1
  name: Empty
  variables: {}
  template: ''
optional:
  version: 1
  name: Optional
  variables:
    items?: []
  template: ''
report:
  version: 1
  name: Report
  variables:
    title: string
    rows:
      - id: number
  template: '{{title}}'
`;

      const { declaration } = compile(source, FILENAME);

      expect(declaration).toContain('render(data?: Record<string, never>): string;');
      expect(declaration).toContain('render(data?: { items?: Array<unknown> | null }): string;');
      expect(declaration).toContain('render(data: { title: string; rows: Array<{ id: number }> }): string;');
      expect(declaration).toContain(
        'declare const prompts: { readonly empty: typeof t0; readonly optional: typeof t1; readonly report: typeof t2 };',
      );
    });
  });
});
