import Handlebars from 'handlebars';

import type { ObjectShape, Shape } from './shape';

export type TemplateSpec = ReturnType<typeof Handlebars.precompile>;

type Scopes = readonly (Shape | null)[];

const BLOCK_HELPERS = new Set(['if', 'unless', 'each']);

// Disable built-in Handlebars helpers that prompt-grimoire does not expose
// so variables named `log`, `lookup`, `with`, etc. interpolate as normal fields.
const KNOWN_HELPERS = {
  if: true,
  unless: true,
  each: true,
  with: false,
  lookup: false,
  log: false,
  helperMissing: false,
  blockHelperMissing: false,
};

export function precompileTemplate(template: string, variables: ObjectShape): TemplateSpec {
  const program = Handlebars.parse(template);

  validateProgram(program, [variables]);

  return Handlebars.precompile(program, {
    noEscape: true,
    knownHelpersOnly: true,
    knownHelpers: KNOWN_HELPERS,
  });
}

function validateProgram(program: hbs.AST.Program, scopes: Scopes): void {
  if (program.blockParams?.length) {
    throw new Error('Block parameters are not supported');
  }

  for (const statement of program.body) {
    switch (statement.type) {
      case 'ContentStatement':
      case 'CommentStatement':
        break;
      case 'MustacheStatement':
        validateMustache(statement as hbs.AST.MustacheStatement, scopes);
        break;
      case 'BlockStatement':
        validateBlock(statement as hbs.AST.BlockStatement, scopes);
        break;
      default:
        throw new Error(`Unsupported expression: ${statement.type}`);
    }
  }
}

function validateMustache(statement: hbs.AST.MustacheStatement, scopes: Scopes): void {
  if (statement.params.length > 0 || statement.hash) {
    throw new Error('Unsupported inline helper');
  }

  resolvePath(statement.path, scopes);

  if (statement.path.type === 'PathExpression') {
    const path = statement.path as hbs.AST.PathExpression;

    if (BLOCK_HELPERS.has(path.original)) {
      throw new Error(`Cannot interpolate helper name "${path.original}" directly; use "this.${path.original}"`);
    }
  }
}

function validateBlock(block: hbs.AST.BlockStatement, scopes: Scopes): void {
  const helper = block.path.original;

  if (!BLOCK_HELPERS.has(helper)) {
    throw new Error(`Unsupported block helper: ${helper ?? block.type}`);
  }

  if (block.params.length !== 1) {
    throw new Error(`Block helper "${helper}" requires exactly one argument`);
  }

  if (block.hash) {
    throw new Error(`Block helper "${helper}" does not support hash parameters`);
  }

  const argument = resolvePath(block.params[0], scopes);

  if (helper === 'each') {
    if (argument?.kind !== 'array') {
      throw new Error('each requires an array');
    }

    validateProgram(block.program, [...scopes, argument.item]);
  } else {
    validateProgram(block.program, scopes);
  }

  // Even for `each`, the else branch executes in the outer scope without a current item.
  if (block.inverse) {
    validateProgram(block.inverse, scopes);
  }
}

function resolvePath(expression: hbs.AST.Expression, scopes: Scopes): Shape | null {
  if (expression.type !== 'PathExpression') {
    throw new Error(`Unsupported path expression: ${expression.type}`);
  }

  const path = expression as hbs.AST.PathExpression;

  if (path.data) {
    throw new Error(`Data variables are not supported: ${path.original ?? path.type}`);
  }

  // `name` starts in the current scope; each `../` steps one scope outward.
  const scope = scopes.at(-1 - path.depth);

  if (scope === undefined) {
    throw new Error(`Path escapes root scope: ${path.original ?? path.type}`);
  }

  let shape = scope;

  for (const field of path.parts) {
    if (shape?.kind !== 'object' || !Object.hasOwn(shape.fields, field)) {
      throw new Error(`Undeclared path: ${path.original}`);
    }

    shape = shape.fields[field].shape;
  }

  return shape;
}
