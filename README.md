# prompt-grimoire

Import a YAML file as a typed prompt module. Templates are precompiled at build time; rendering uses the Handlebars runtime and validates inputs with `zod/mini`.

```js
// vite.config.mjs
import grimoire from "prompt-grimoire/vite";
export default { plugins: [grimoire()] };
```

```yaml
# hello.prompt.yml
entry:
  name: Hello
  version: 1
  variables:
    names: [string]
  template: "{{#each names}}Hello, {{this}}! {{/each}}"
```

```ts
import { entry } from "./hello.prompt.yml";
entry.render({ names: ["Ada"] }); // 'Hello, Ada! '
```

Supported variables are strings, numbers, booleans, nested objects and arrays; `variables` may be omitted for static templates. A `?` after a field name makes it optional and nullable. Use field paths, `this`, `../`, `if`, `unless`, `else` and `each` over arrays. Invalid input throws a `TypeError` with the template name. Rendering preserves input text without HTML escaping.

For esbuild or Rolldown, import the plugin from `prompt-grimoire/esbuild` or `prompt-grimoire/rolldown`. All plugins accept `include` (default `**/*.prompt.{yml,yaml}`), `root` and `outDir` (default `node_modules/.prompt-grimoire`). Use a dedicated output directory per project. Paths inside it mirror the input tree.

For TypeScript, configure `allowArbitraryExtensions: true` and `rootDirs: [".", "./node_modules/.prompt-grimoire"]` in `compilerOptions`, adjusting the paths if the configuration and generator roots differ. To typecheck before building, run `prompt-grimoire generate && tsc --noEmit`. The CLI accepts the same options through an optional `prompt-grimoire.config.mjs` default export, or `--config path`. Plugins take options directly and do not load this file implicitly.
