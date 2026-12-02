import type { ObjectShape, Shape } from './shape';
import type { TemplateSpec } from './template';

export interface TemplateDefinition {
  name: string;
  version: number;
  schema: ObjectShape;
}

export interface CompiledTemplate {
  key: string;
  binding: string;
  definition: TemplateDefinition;
  spec: TemplateSpec;
}

export function emitModule(templates: CompiledTemplate[]): string {
  const lines = ["import { createTemplate } from 'prompt-grimoire/runtime';"];

  for (const { binding, key, definition, spec } of templates) {
    lines.push(
      `const ${binding} = createTemplate(${JSON.stringify(definition)}, ${spec});`,
      `export { ${binding} as ${key} };`,
    );
  }

  const defaultMembers = templates.map(({ key, binding }) => `${key}: ${binding}`);
  lines.push(`export default { ${defaultMembers.join(', ')} };`);

  return lines.join('\n');
}

export function emitDeclaration(templates: CompiledTemplate[]): string {
  const lines: string[] = [];

  for (const { binding, key, definition } of templates) {
    const { name, version, schema } = definition;
    const allFieldsOptional = Object.values(schema.fields).every((field) => field.optional);
    const paramSuffix = allFieldsOptional ? '?' : '';

    lines.push(
      `declare const ${binding}: {`,
      `  readonly name: ${JSON.stringify(name)};`,
      `  readonly version: ${version};`,
      `  render(data${paramSuffix}: ${printType(schema)}): string;`,
      '};',
      `export { ${binding} as ${key} };`,
    );
  }

  const defaultMembers = templates.map(({ key, binding }) => `readonly ${key}: typeof ${binding}`);
  lines.push(`declare const prompts: { ${defaultMembers.join('; ')} };`, 'export default prompts;');

  return lines.join('\n');
}

function printType(shape: Shape | null): string {
  if (shape === null) {
    return 'unknown';
  }

  if (shape.kind === 'array') {
    return `Array<${printType(shape.item)}>`;
  }

  if (shape.kind !== 'object') {
    return shape.kind;
  }

  const members = Object.entries(shape.fields).map(([name, field]) => {
    const fieldType = printType(field.shape);
    return field.optional ? `${name}?: ${fieldType} | null` : `${name}: ${fieldType}`;
  });

  return members.length > 0 ? `{ ${members.join('; ')} }` : 'Record<string, never>';
}
