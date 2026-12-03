## Verification Commands

After making changes, always run formatting, linting, typechecking, and tests before completing the task:

```bash
npm run format
npm run lint
npm run typecheck
npm test
```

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
