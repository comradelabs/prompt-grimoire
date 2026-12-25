---
name: Code Review
version: 2
variables:
  language: string
  files:
    - path: string
  note?: string
---

# {{language}} Review

{{#each files}}
- `{{path}}`
{{/each}}
{{#if note}}
Note: {{note}}
{{/if}}
---

```ts
const raw = "\{{literal}}";
```
