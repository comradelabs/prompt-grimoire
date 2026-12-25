<div align="center">

<img src="https://raw.githubusercontent.com/comradelabs/prompt-grimoire/main/docs/banner.jpeg" width="100%" alt="Prompt Grimoire" />

**Typed YAML and Markdown prompt templates, precompiled at build time.**

Import `.prompt.yml`, `.prompt.yaml`, and `.prompt.md` files directly as typed ES modules.
Templates are checked and precompiled with Handlebars at build time, with lightweight runtime validation via Zod Mini.

[![npm](https://img.shields.io/npm/v/prompt-grimoire?color=6b34db)](https://www.npmjs.com/package/prompt-grimoire)
[![Release](https://img.shields.io/github/v/release/comradelabs/prompt-grimoire?label=release&color=6b34db)](https://github.com/comradelabs/prompt-grimoire/releases)
[![License](https://img.shields.io/github/license/comradelabs/prompt-grimoire?color=6b34db)](https://github.com/comradelabs/prompt-grimoire/blob/main/LICENSE)
[![CI](https://github.com/comradelabs/prompt-grimoire/actions/workflows/code-quality.yml/badge.svg?branch=main)](https://github.com/comradelabs/prompt-grimoire/actions/workflows/code-quality.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.18-6b34db)](https://nodejs.org/)

[Quick Start](#quick-start) · [Installation](#installation) · [Usage](#usage) · [Bundler Adapters](#bundler-adapters) · [CLI](#cli) · [Configuration](#configuration--options) · [Contributing](#contributing)

</div>

---

`prompt-grimoire` lets you author prompts in YAML or Markdown alongside a lightweight variable schema and import them straight into TypeScript or JavaScript as ready-to-call functions:

- **Build-time precompilation** — templates are parsed, validated, and precompiled with Handlebars during the build. The published ESM renderer (`prompt-grimoire/runtime`) imports only `handlebars/runtime.js` and `zod/mini`; the Handlebars compiler never ships to your app bundle.
- **Generated TypeScript declarations** — emits `.d.yml.ts` / `.d.yaml.ts` / `.d.md.ts` files mirroring your source tree so every imported prompt has exact parameter and return types.
- **Compile-time template validation** — catches undeclared variable paths, invalid block helpers, unsupported constructs, cyclic YAML anchors, and invalid/duplicate field names before runtime.
- **Runtime input validation** — validates arguments on every `render()` call with `zod/mini` and throws a `TypeError` prefixed with the template name (with the Zod error attached as `cause`).
- **Isolated & unescaped rendering** — runs on a dedicated `Handlebars.create()` instance so host mutations cannot affect prompt output, and preserves text verbatim without HTML escaping.
- **Multi-bundler support** — ships adapters for Vite, esbuild, Rolldown, Rollup, Webpack, Rspack, Rsbuild, Farm, and Bun, plus a CLI and programmatic generator API.

---

## Installation

Requires **Node.js >= 22.18** (ESM).

```bash
npm install prompt-grimoire
```

```bash
pnpm add prompt-grimoire
```

```bash
yarn add prompt-grimoire
```

```bash
bun add prompt-grimoire
```

### TypeScript Setup

Enable `allowArbitraryExtensions` and add the generated-files directory to `rootDirs` in `tsconfig.json` so TypeScript resolves the generated `.d.yml.ts` / `.d.yaml.ts` / `.d.md.ts` declarations next to your source files:

```json
{
  "compilerOptions": {
    "allowArbitraryExtensions": true,
    "rootDirs": [".", "./node_modules/.prompt-grimoire"]
  }
}
```

The second entry in `rootDirs` must point to the temporary directory where `prompt-grimoire` writes generated files (`outDir`, which defaults to `./node_modules/.prompt-grimoire`). If you configure a custom `root` or `outDir` (for example, `root: 'src'` or `outDir: '.generated/prompts'`), specify those same custom paths in `rootDirs` relative to `tsconfig.json`:

```json
{
  "compilerOptions": {
    "allowArbitraryExtensions": true,
    "rootDirs": ["./src", "./src/.generated/prompts"]
  }
}
```

To run typechecking in CI or before a build, generate declarations first:

```bash
npx prompt-grimoire generate && npx tsc --noEmit
```

### Quick Start

1. **Create a prompt file** (`src/hello.prompt.yml`):

   ```yaml
   greeting:
     name: Greeting
     version: 1
     variables:
       names: [string]
     template: '{{#each names}}Hello, {{this}}! {{/each}}'
   ```

2. **Add the adapter for your bundler** (e.g. `vite.config.ts`):

   ```ts
   import grimoire from 'prompt-grimoire/vite';
   import { defineConfig } from 'vite';

   export default defineConfig({
     plugins: [grimoire()],
   });
   ```

3. **Import and render**:

   ```ts
   import { greeting } from './hello.prompt.yml';

   const text = greeting.render({ names: ['Ada', 'Lin'] });
   // "Hello, Ada! Hello, Lin! "
   ```

## Usage

### Prompt File Formats

`prompt-grimoire` supports two prompt file formats:

- **YAML collections** (`.prompt.yml` / `.prompt.yaml`) — multiple named prompts per file, exported as named exports and on `export default`.
- **Markdown prompts** (`.prompt.md`) — one prompt per file with optional YAML frontmatter, exported as `export default`.

#### YAML Format (`.prompt.yml` / `.prompt.yaml`)

Each `.prompt.yml` / `.prompt.yaml` file contains one or more top-level named entries. Every entry becomes a named export (and is also included on the module's `default` export). JavaScript reserved words (such as `class`) are supported as export names; `default` and `Object.prototype` keys are disallowed.

```yaml
persona:
  name: Persona
  version: 1
  variables:
    context?: string
    participants:
      - name: string
        active: boolean
        score: number
    tags: []
  template: |
    {{#if context}}
    {{context}}
    {{else}}
    No context
    {{/if}}
    {{#each participants}}
    - {{name}} ({{score}})
    {{else}}
    No participants
    {{/each}}

staticNotice:
  name: Static Notice
  version: 1
  template: 'Always be concise.'
```

#### Entry Fields

| Field | Required | Description |
| --- | --- | --- |
| `name` | Yes | Non-empty display name used in metadata (`prompt.name`) and validation errors. |
| `version` | No | Positive integer (`>= 1`), defaults to `1`. Exposed as `prompt.version`. |
| `variables` | No | Variable schema object. Omit (or pass `{}`) for static prompts without parameters. |
| `template` | YAML: Yes / Markdown: Disallowed | Handlebars template string. In `.prompt.md`, the Markdown body is the template and `template` is rejected in frontmatter. |

#### Markdown Format (`.prompt.md`)

Each `.prompt.md` file defines a single prompt exported as `export default`, with required YAML frontmatter (declaring `name`, plus optional `version` and `variables`) followed by the Markdown/Handlebars template body.

```markdown
---
name: Code Review
version: 2
variables:
  language: string
  files:
    - path: string
---
Review the following {{language}} files:

{{#each files}}
- `{{path}}`
{{/each}}
```

```ts
import codeReview from './code-review.prompt.md';

const text = codeReview.render({
  language: 'TypeScript',
  files: [{ path: 'src/index.ts' }],
});
```

- Leading and trailing whitespace around the Markdown body (such as blank lines after the closing `---` fence and the trailing EOF newline) is trimmed via `body.trim()`, while all internal formatting, indentation, code fences, and `---` horizontal rules are preserved verbatim.
- `**/.github` is excluded by default so GitHub Copilot `.github/prompts/*.prompt.md` files are not compiled.
- If your bundler configures a generic Markdown loader (such as a `/\.md$/` rule for MDX or raw imports), exclude `/\.prompt\.md$/` from that loader so `prompt-grimoire` handles `.prompt.md` files cleanly.

#### Supported Variable Types

| YAML Syntax | TypeScript Type | Notes |
| --- | --- | --- |
| `field: string` | `string` | Primitive string |
| `field: number` | `number` | Primitive number (`NaN` rejected) |
| `field: boolean` | `boolean` | Primitive boolean |
| `field?: T` | `field?: T \| null` | Optional and nullable (`undefined` or `null`) |
| `field: { a: string }` | `{ a: string }` | Nested object (arbitrary depth) |
| `field: [string]` or `- name: string` | `Array<T>` | Typed array (at most one item shape) |
| `field: []` | `Array<unknown>` | Untyped array |
| *(omitted or `{}`)* | `data?: Record<string, never>` | `render()` can be called with no arguments |

Non-cyclic YAML anchors (`&anchor` / `*anchor`) are supported for reusing shapes; cyclic anchors fail compilation.

#### Supported Template Syntax

Templates use a strict, statically checked subset of [Handlebars](https://handlebarsjs.com/guide/).

At build time, `prompt-grimoire` parses each template into a Handlebars AST, validates every path and block against your declared `variables` schema, and runs [Handlebars precompilation](https://handlebarsjs.com/installation/precompilation.html) (`noEscape: true`, `knownHelpersOnly: true`) to emit a ready-to-execute template spec. Because all parsing, validation, and compilation happen during the build, very little work remains at runtime: `prompt-grimoire/runtime` imports only the lightweight [Handlebars runtime](https://handlebarsjs.com/installation/precompilation.html#usage) (`handlebars/runtime.js`, isolated via `Handlebars.create()`) to invoke the precompiled function and [Zod Mini](https://zod.dev/packages/mini) (`zod/mini`) to validate inputs. No template compiler ships to your bundle and no template strings are parsed at runtime.

- [Path expressions](https://handlebarsjs.com/guide/expressions.html#path-expressions): `{{name}}`, `{{user.name}}`, `{{this}}`, `{{./name}}`, parent scopes `{{../title}}`
- [Built-in conditionals](https://handlebarsjs.com/guide/builtin-helpers.html#if): `{{#if cond}}...{{else if other}}...{{else}}...{{/if}}`, [`{{#unless cond}}...{{/unless}}`](https://handlebarsjs.com/guide/builtin-helpers.html#unless)
- [Array loops](https://handlebarsjs.com/guide/builtin-helpers.html#each): `{{#each items}}...{{else}}...{{/each}}`
- [Comments](https://handlebarsjs.com/guide/expressions.html#comments): `{{! comment }}`
- Variables named after disabled built-in helpers (`log`, `lookup`, `with`) work directly (`{{log}}`); variables named after active block helpers (`if`, `unless`, `each`) can be interpolated with `{{this.each}}` or `{{./each}}`.
- Inline helpers, partials, block parameters (`as |item|`), hash arguments, and `@data` variables are intentionally rejected at compile time to keep templates static and type-safe.

#### Runtime API

Every exported prompt object has the following shape:

```ts
interface CompiledPrompt<TData> {
  readonly name: string;
  readonly version: number;
  render(data: TData): string;
}
```

When all fields are optional (or `variables` is omitted), `data` is optional (`render(data?: ...)`). Passing invalid input throws a `TypeError` whose message starts with `<name>:` and whose `cause` is the underlying Zod error.

### Bundler Adapters

Import the adapter matching your build tool and add `grimoire()` to its `plugins` array:

| Bundler | Import Path | Runnable Example |
| --- | --- | --- |
| Vite | `prompt-grimoire/vite` | [`example/vite.config.ts`](./example/vite.config.ts) |
| esbuild | `prompt-grimoire/esbuild` | [`example/esbuild.config.ts`](./example/esbuild.config.ts) |
| Rolldown | `prompt-grimoire/rolldown` | [`example/rolldown.config.ts`](./example/rolldown.config.ts) |
| Rollup | `prompt-grimoire/rollup` | [`example/rollup.config.ts`](./example/rollup.config.ts) |
| Webpack | `prompt-grimoire/webpack` | [`example/webpack.config.ts`](./example/webpack.config.ts) |
| Rspack | `prompt-grimoire/rspack` | [`example/rspack.config.ts`](./example/rspack.config.ts) |
| Rsbuild | `prompt-grimoire/rsbuild` | [`example/rsbuild.config.ts`](./example/rsbuild.config.ts) |
| Farm | `prompt-grimoire/farm` | [`example/farm.build.ts`](./example/farm.build.ts) |
| Bun | `prompt-grimoire/bun` | [`example/bun.config.ts`](./example/bun.config.ts) |

> **Note (Farm):** The Node example in [`example/farm.build.ts`](./example/farm.build.ts) externalizes `prompt-grimoire/runtime` to avoid a Farm production bundling issue with Zod.

#### Vite

```ts
import grimoire from 'prompt-grimoire/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [grimoire()],
});
```

#### esbuild

```ts
import { build } from 'esbuild';
import grimoire from 'prompt-grimoire/esbuild';

await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'esm',
  outfile: 'dist/main.mjs',
  plugins: [grimoire()],
});
```

#### Rolldown

```ts
import grimoire from 'prompt-grimoire/rolldown';
import { defineConfig } from 'rolldown';

export default defineConfig({
  input: 'src/main.ts',
  output: { file: 'dist/main.mjs', format: 'es' },
  plugins: [grimoire()],
});
```

### CLI

Use the CLI to generate `.mjs` and `.d.yml.ts` / `.d.yaml.ts` / `.d.md.ts` artifacts ahead of time (for example, before `tsc --noEmit` or in a `prepare` script):

```bash
# Uses defaults or auto-discovers ./prompt-grimoire.config.mjs
npx prompt-grimoire generate

# Uses an explicit config file
npx prompt-grimoire generate --config configs/prompt-grimoire.config.mjs
```

The generator:

- Mirrors your source directory structure inside `outDir`.
- Writes files atomically and skips unchanged files to preserve timestamps.
- Cleans up stale generated artifacts when prompt files are renamed or deleted.
- Refuses to overwrite manually authored files that do not start with `// Generated by prompt-grimoire.`.

### Programmatic API

You can also invoke the generator directly from Node.js scripts or custom tooling:

```ts
import { generator } from 'prompt-grimoire';

const grimoire = generator({
  root: '.',
  outDir: 'node_modules/.prompt-grimoire',
  include: '**/*.prompt.{yml,yaml,md}',
});

// Generate artifacts for all matching files and prune stale ones
await grimoire.generate();

// Or check and emit a single file
if (grimoire.matches('src/hello.prompt.yml')) {
  const { code, files } = await grimoire.emit('src/hello.prompt.yml');
}
```

## Configuration & Options

All bundler adapters, the programmatic `generator()`, and the CLI config file accept the same `PromptOptions` object:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `root` | `string` | `'.'` | Project root directory used to discover prompt files and compute mirrored relative paths. |
| `outDir` | `string` | `'node_modules/.prompt-grimoire'` | Output directory for generated `.mjs` and `.d.{yml,yaml,md}.ts` artifacts, resolved relative to `root`. Must not equal or contain `root`. Use a dedicated directory per project. |
| `include` | `string \| readonly string[]` | `'**/*.prompt.{yml,yaml,md}'` | Glob pattern (or list of patterns) relative to `root` selecting prompt files. Leading `./` prefixes are normalized automatically. |

`**/node_modules`, `**/.git`, `**/.github`, and `outDir` (when inside `root`) are always excluded from discovery.

### Config File (`prompt-grimoire.config.mjs`)

For the CLI, you can place a `prompt-grimoire.config.mjs` file in your project root (or pass `--config <path>`) with a default export:

```js
export default {
  root: 'src',
  outDir: '../node_modules/.prompt-grimoire',
  include: ['**/*.prompt.{yml,yaml,md}'],
};
```

- Paths in a config file (`root`, and `outDir` via `root`) are resolved relative to the **config file's directory**.
- Bundler plugins take options directly (e.g. `grimoire({ outDir: '...' })`) and **do not** load `prompt-grimoire.config.mjs` implicitly. When `root` is omitted in a bundler plugin, it defaults to the bundler's project root / working directory.

## Contributing

Contributions, bug reports, and pull requests are welcome!

### Local Development

```bash
git clone git@github.com:comradelabs/prompt-grimoire.git
cd prompt-grimoire
npm install
```

### Workspace Scripts

| Command | Description |
| --- | --- |
| `npm run build` | Typechecks `src/` and builds `packages/prompt-grimoire/dist` with `tsdown`. |
| `npm run typecheck` | Generates prompt declarations and runs TypeScript checks for both `prompt-grimoire` and `example`. |
| `npm test` | Runs `build`, `typecheck`, and the Vitest suite (unit, integration, and bundler adapter tests). |
| `npm run test:coverage` | Runs the Vitest suite with V8 coverage reporting. |
| `npm run format` / `npm run format:check` | Formats files or checks formatting with `oxfmt`. |
| `npm run lint` / `npm run lint:check` | Fixes or checks lint issues with `oxlint`. |

Before opening a pull request, make sure `npm run format:check`, `npm run lint:check`, `npm run typecheck`, and `npm test` all pass. See [`AGENTS.md`](./AGENTS.md) for testing conventions and mock patterns.

## Author

Created and maintained by [**Andrei Piatrou**](https://github.com/ndt080) at [comradelabs](https://github.com/comradelabs).

## License

[MIT](./LICENSE) © 2026 comradelabs
