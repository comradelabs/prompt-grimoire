## Verification Commands

After making changes, always run formatting, linting, typechecking, and tests before completing the task:

```bash
npm run format
npm run lint
npm run typecheck
npm test
```

## Design and Coding Principles

### Reuse Existing Code and Package Primitives First

Before writing a new utility, type, or module, check what is already available:

- Check the codebase for existing helpers, types, and compiler/runtime primitives.
- Check installed external dependencies and Node.js built-ins for existing utilities and types instead of
  re-implementing them.
- Reuse or extend an existing primitive rather than duplicating it; write a new one only when nothing fits cleanly.

### Separation of Concerns and Layered Decomposition

Separate domain and compilation logic from generic data structures and low-level plumbing. Do not mix filesystem I/O,
CLI argument handling, bundler adapter wiring, or generic AST traversal mechanics into prompt compilation, validation,
or emission modules.

- When a feature requires a reusable mechanism (such as an AST walker/visitor, a schema shape resolver, a code emitter,
  or a filesystem discovery helper), extract that mechanism into its own layer with a clear contract and compose or call
  it from the domain module.
- Apply this layering consistently across functional pipelines, closures, and class-based code.
- **Pass ambient context at boundaries:** Accept ambient inputs (`cwd`, `args`, options) as explicit parameters instead
  of reading process globals deep inside modules, and inject external adapters only at seams that genuinely vary across
  implementations or callers.
- **Keep co-changing code together:** Group logic that changes for the same reason into one module (avoiding scattered
  edits across files), and split modules that accumulate unrelated reasons to change.

### Avoid Shallow Abstractions and Code for Code's Sake

Prefer **deep modules** — significant behavior hidden behind a small, simple interface (few entry points, minimal
parameters) — over shallow pass-throughs whose interface is nearly as complex as the implementation. Every helper or
wrapper must justify its indirection by hiding real complexity, enforcing an invariant, or serving multiple call sites.

- Do not extract trivial single-use wrappers around a simple expression or property lookup — inline them.
- **Apply the deletion test:** Imagine deleting a helper or wrapper — if complexity vanishes, it is a shallow
  middle-man; if complexity reappears across multiple callers, it earns its keep.
- **Avoid speculative seams:** Do not introduce an abstraction seam, port, or hook unless at least two concrete adapters
  or callers actually vary across it (e.g., production and test, or multiple bundler adapters). A single-adapter seam is
  speculative indirection.
- **Keep internal decomposition private:** A deep module may be internally composed of small, focused helpers without
  exposing them through its public interface.
- Avoid ceremonial branching, redundant guards, and unnecessary wrapper objects when a direct expression communicates
  the same intent cleanly.
- Judge potential abstractions by long-term maintainability — duplicating a few simple lines is often clearer and easier
  to evolve than maintaining a rigid wrapper that gradually accumulates special-case options.

### Build Composable Primitives, Not Swiss-Army Abstractions

Keep utilities and modules focused on a single, composable responsibility:

- Do not create "Swiss-army" functions that bundle unrelated steps (parsing, validation, formatting, I/O, fallbacks)
  behind flags or option bags.
- Do not bury reusable parsing, validation, or normalization logic inside a hyper-narrow, file-local helper that
  hardcodes a single call site's projection (such as picking the first element, reading one field, or applying a local
  fallback).
- When real structural or type complexity exists, extract a typed, general-purpose primitive that returns clean
  structured data, and perform the trivial context-specific selection or fallback at the call site. Equally, do not
  over-engineer trivial expressions into shared utilities.

### Utilities: Declarations, JSDoc, and Purity

- **Top-level declarations:** Declare module-level utilities and helpers using `function name(...) {}` declarations
  rather than `const` arrow functions. Function hoisting lets sibling functions in the same file call each other
  regardless of declaration order.
- **Closures:** Inside closures (callbacks, plugin hooks, and local scopes), prefer `const fn = () => {}` arrow
  functions.
- **Mandatory JSDoc on utilities:** Document reusable utilities with proper JSDoc blocks (`/** ... */` with description,
  `@param`, `@returns`, and `@example` where helpful) — never plain `//` or `/* ... */` comments. JSDoc powers editor
  hover docs and helps agents discover and reuse existing utilities accurately.
- **No noisy or self-evident comments:** Do not add JSDoc or comments to interfaces, options, class methods, or fields
  when the identifier and TypeScript signature already make the intent clear. Outside utilities, add comments only to
  explain non-obvious contracts, invariants, side effects, or subtle edge cases (such as bundler quirks or ordering
  constraints).
- **Prefer pure functions (recommended):** Pass required inputs explicitly as parameters and minimize reading ambient
  state or causing side effects outside the function's arguments. This is a recommendation rather than a rigid rule
  (filesystem, CLI, and bundler adapter utilities naturally interact with the environment).

### TypeScript Conventions

- **Prefer `interface` over `type`** for object shapes, models, and option/config contracts. Use `type` only when an
  interface cannot express the construct (unions, intersections, tuples, mapped/conditional types, or aliases for
  primitives and function signatures).
- **Model domain concepts explicitly:** Avoid passing raw primitives or repeated parameter clusters (data clumps) when a
  dedicated domain interface or discriminated union makes the contract and invariants explicit.
- **Qualify ambiguous domain names:** Use precise, domain-qualified identifiers (e.g., `PromptSchema`,
  `TemplateValidationError`) rather than generic nouns (`Schema`, `Error`, `Data`) when multiple concepts coexist in the
  same context.
- **Consolidate repeated dispatch:** When the same `switch` or `if`-cascade over a discriminant recurs across call
  sites, replace it with a shared lookup map or dispatch table.

## Testing Instructions

### Rule Precedence

The rules in this document are the **single source of truth** for writing tests in this project and always take
priority over any pre-existing test files. Existing tests may have been written before the current rules and can
violate them — treat such tests as technical debt, not as templates.

When writing or modifying tests:

- Follow the rules in this document. Do not copy patterns from neighboring test files without first verifying that
  they conform to these rules.
- If an existing test conflicts with these rules, prefer the rules. When you touch such a test, bring it into
  compliance as part of your change; do not propagate the violating pattern to new files.
- If the rules in this document and the code under test conflict (e.g., the code makes a rule impossible to follow),
  stop and ask before improvising — do not silently downgrade the rules.
- If you believe a rule is wrong or outdated, propose a change to this document instead of working around it in
  individual test files.

### Test Case Naming Convention

To maintain consistency in naming, follow these rules:

- All test cases in a file are wrapped in a root `describe('EntityNameBeingTested', () => {})` block. The name is
  specified in `Capitalized Case` format or as the exact name of the utility/function under test (e.g.,
  `SomeModule`, `someHelper`).
- Nested `describe` blocks are generally discouraged. Use them only when a file contains many related test cases —
  for example, to group related scenarios. When used, name the group in `Capitalized Case` format (e.g.,
  `Validation`, `Error Handling`).
- Test cases (`it`) should have descriptive names starting with the word `should` (e.g., `should parse valid input`,
  `should throw on missing required field`).

### Formatting Style

Test code must follow the same formatting and lint rules enforced by `oxfmt` and `oxlint` across the repository. In
addition to the auto-formatted output, follow the convention below:

- Prefer single-line object and array literals when they fit within the formatter's line-length limit (`printWidth:
  120`). Write the literal on a single line by default and let `oxfmt` wrap it only when it exceeds the limit — do
  not pre-wrap literals manually.

```ts
// avoid
const result = compile(source, {
  name: 'Greeting',
  version: 1,
});

// prefer
const result = compile(source, { name: 'Greeting', version: 1 });
```

After writing or modifying tests, always run the formatter and linter and fix any reported issues before completing
the task:

```bash
npm run format
npm run lint
```

### Behavioral Testing and Mocking Discipline

Tests exist to verify observable behavior at public seams so they remain resilient to internal refactors:

- **Test through public interfaces, not internals:** Assert on observable outcomes through a module's public seam rather
  than testing private helpers, checking internal collaborator call counts or order, or inspecting internal state
  through side channels. Tests should describe *what* a module guarantees, not *how* it is wired.
- **Avoid tautological assertions:** Never compute expected values by mirroring the implementation under test. Derive
  expected values from an independent source of truth (known-good literals, worked examples, or specs).
- **Mock only at external seams and prevent mock drift:** Prefer testing through real in-process collaborators (parsers,
  validators, compilers, emitters) and local stand-ins (temporary directories via `do*` helpers). Mock only true
  external boundaries (process globals, time/randomness, or bundler/filesystem hooks when needed) — never internal
  modules you own. Keep boundary mocks faithful to the real dependency's actual types and behavior so tests do not pass
  against nonexistent contracts.
- **Replace, don't layer when deepening modules:** When shallow helpers are consolidated behind a deeper module
  interface, replace their obsolete internal unit tests with tests at the new public interface rather than keeping both
  layers.
- **Lock down bugs at the real seam:** When fixing a bug, first write a minimal, deterministic failing regression test
  at the seam where the bug actually manifests (not a shallower unit test that misses the triggering interaction), watch
  it fail, then apply the fix and verify it passes. Remove any temporary debug instrumentation before finishing.

### Writing Vitest Tests

When writing Vitest tests, follow these rules:

- Mocks, spies, and temporary filesystem state must be cleaned up and reset in every test to avoid flaky behavior
  when test files run in parallel.
- Use `beforeEach` for setup — creating temporary directories, spies, and initial state; use `afterEach` for cleanup
  and resetting mocks (`vi.clearAllMocks()`, `vi.restoreAllMocks()`, removing temporary directories, restoring
  `process.exitCode`).
- Perform general mock cleanup and reset only in `afterEach`, not in `beforeEach`. Resetting a specific mock within a
  test case is acceptable only when required by the test logic:
  - acceptable: declare `vi.spyOn` -> act -> reset spy -> act again;
  - not acceptable: `vi.clearAllMocks()` -> act;
  - not acceptable: arrange -> act -> `vi.clearAllMocks()`.
- Use `it.concurrent` for parallel execution when a test is fully isolated and does not touch shared mutable state,
  process globals (`process.exitCode`, `console.*`), or shared output paths.
- Do not use `it.concurrent` if isolation would require moving setup/cleanup into the start and end of each test
  body — in that case, keep tests sequential.
- Declare test data explicitly inside each test using `define*Mock` and `do*` helpers rather than hiding inputs
  behind a `setup()` helper full of flags and overrides. A slightly longer test with every input visible in place is
  easier to read and maintain.
- Do not use arbitrary delays such as `await new Promise((resolve) => setTimeout(resolve, WAIT_MS))` — this is
  forbidden.

### Test Utilities and Mocks

Reusable test utilities, data builders, and mocks live in `packages/prompt-grimoire/test/mocks/`. Static fixture
files (such as `.prompt.yml` files compiled through Vite during tests) live in `packages/prompt-grimoire/test/fixtures/`.

#### Data Builders (`define*Mock`)

Test data builders use the `define[Entity]Mock` pattern and provide a **zero-merging** mock system where parent mocks
compose child mocks recursively. Every builder must strictly follow this implementation template:

- Accept a single parameter `initialData: Partial<Entity> = {}` and return `Entity`.
- Return a plain object literal of valid defaults followed by `...initialData` and `satisfies Entity`.
- **No merging, no conditional logic, and no branching** inside a builder (no `if`, ternaries, deep merge, or
  derived/transformed fields).
- Populate nested sub-entities by calling their own `define[SubEntity]Mock()`. Callers override nested fields by
  composing builders explicitly at the call site.
- If a blank baseline is also needed, export a companion `defineEmpty[Entity]Mock` following the exact same template.
- Re-export `define*Mock` builders and stateless helpers from `test/mocks/index.ts`. Never re-export `setup*Mock`
  files from `index.ts`, as importing them triggers side-effect module mocks.

```ts
export function defineChildMock(initialData: Partial<Child> = {}): Child {
  return {
    name: 'default',
    ...initialData,
  } satisfies Child;
}

export function defineParentMock(initialData: Partial<Parent> = {}): Parent {
  return {
    id: 'parent-1',
    child: defineChildMock(),
    ...initialData,
  } satisfies Parent;
}

// Composing overrides at the call site (zero merging):
const parent = defineParentMock({ child: defineChildMock({ name: 'custom' }) });
```

#### Action & Workspace Helpers (`do*`)

Imperative helpers that perform filesystem operations, execute the CLI, or run bundler builds use the `do[Action]`
pattern (e.g., `doTempDir`, `doWritePromptFile`, `doRunCli`, `doBuildWithVite`).

- Always create temporary workspaces under `os.tmpdir()` — never write temporary files or directories into the
  repository tree.
- Return the created paths or execution results directly so each test asserts explicitly on them.
- Clean up all temporary directories in `afterEach`.

#### Module Mocks (`setup*Mock`)

Module mocks can be declared:

1. **Globally** — in Vitest setup files if needed across the entire suite.
2. **Locally** — in the test file or in `test/mocks/setup[Entity]Mock.ts` when reused across multiple test files.

Some module mocks must execute before other imports. Import the corresponding `setup*Mock` file at the top of the
test file:

```ts
import './mocks/setupExampleMock';

import { exampleMock } from './mocks/setupExampleMock';

import { target } from '@/target';
```

Importing a `setup*Mock` file applies **all** mocks defined in it, not just imported exports. Keep unrelated mocks in
separate files.
