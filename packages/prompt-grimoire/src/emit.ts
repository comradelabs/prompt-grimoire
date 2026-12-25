import type { CompiledPromptEntry, CompileResult, NamedCompiledPromptEntry } from './ir';
import type { Shape } from './shape';

export abstract class PromptEmitter<TCompiled> {
  protected static readonly RUNTIME_IMPORT = "import { createTemplate } from 'prompt-grimoire/runtime';";

  protected static emitBinding({ binding, definition, spec }: CompiledPromptEntry): string {
    return `const ${binding} = createTemplate(${JSON.stringify(definition)}, ${spec});`;
  }

  protected static emitEntryDeclaration({ binding, definition }: CompiledPromptEntry): string[] {
    const { name, version, schema } = definition;
    const allFieldsOptional = Object.values(schema.fields).every((field) => field.optional);
    const paramSuffix = allFieldsOptional ? '?' : '';

    return [
      `declare const ${binding}: {`,
      `  readonly name: ${JSON.stringify(name)};`,
      `  readonly version: ${version};`,
      `  render(data${paramSuffix}: ${PromptEmitter.printType(schema)}): string;`,
      '};',
    ];
  }

  protected static printType(shape: Shape | null): string {
    if (shape === null) {
      return 'unknown';
    }

    if (shape.kind === 'array') {
      return `Array<${PromptEmitter.printType(shape.item)}>`;
    }

    if (shape.kind !== 'object') {
      return shape.kind;
    }

    const members = Object.entries(shape.fields).map(([name, field]) => {
      const fieldType = PromptEmitter.printType(field.shape);
      return field.optional ? `${name}?: ${fieldType} | null` : `${name}: ${fieldType}`;
    });

    return members.length > 0 ? `{ ${members.join('; ')} }` : 'Record<string, never>';
  }

  emit(compiled: TCompiled): CompileResult {
    return {
      code: this.emitModule(compiled),
      declaration: this.emitDeclaration(compiled),
    };
  }

  protected abstract emitModule(compiled: TCompiled): string;
  protected abstract emitDeclaration(compiled: TCompiled): string;
}

export class SinglePromptEmitter extends PromptEmitter<CompiledPromptEntry> {
  protected emitModule(entry: CompiledPromptEntry): string {
    return [PromptEmitter.RUNTIME_IMPORT, PromptEmitter.emitBinding(entry), `export default ${entry.binding};`].join(
      '\n',
    );
  }

  protected emitDeclaration(entry: CompiledPromptEntry): string {
    return [...PromptEmitter.emitEntryDeclaration(entry), `export default ${entry.binding};`].join('\n');
  }
}

export class CollectionPromptEmitter extends PromptEmitter<readonly NamedCompiledPromptEntry[]> {
  protected emitModule(entries: readonly NamedCompiledPromptEntry[]): string {
    const lines = [PromptEmitter.RUNTIME_IMPORT];

    for (const entry of entries) {
      lines.push(PromptEmitter.emitBinding(entry), `export { ${entry.binding} as ${entry.key} };`);
    }

    const defaultMembers = entries.map(({ key, binding }) => `${key}: ${binding}`);
    lines.push(`export default { ${defaultMembers.join(', ')} };`);

    return lines.join('\n');
  }

  protected emitDeclaration(entries: readonly NamedCompiledPromptEntry[]): string {
    const lines: string[] = [];

    for (const entry of entries) {
      lines.push(...PromptEmitter.emitEntryDeclaration(entry), `export { ${entry.binding} as ${entry.key} };`);
    }

    const defaultMembers = entries.map(({ key, binding }) => `readonly ${key}: typeof ${binding}`);
    lines.push(`declare const prompts: { ${defaultMembers.join('; ')} };`, 'export default prompts;');

    return lines.join('\n');
  }
}
