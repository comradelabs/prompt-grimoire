import type { CompiledPromptEntry, CompileResult, NamedCompiledPromptEntry } from './ir';
import type { Shape } from './shape';

export abstract class PromptEmitter<TCompiled> {
  protected static readonly RUNTIME_IMPORT = "import { createTemplate } from 'prompt-grimoire/runtime';";

  protected static emitBinding({ binding, definition, spec }: CompiledPromptEntry): string {
    return `const ${binding} = createTemplate(${JSON.stringify(definition)}, ${spec});`;
  }

  protected static emitRuntimeTypeImport(entries: readonly CompiledPromptEntry[]): string {
    const types: string[] = [];

    if (entries.some((entry) => entry.definition.output === undefined)) {
      types.push('CompiledPrompt');
    }

    if (entries.some((entry) => entry.definition.output !== undefined)) {
      types.push('StructuredCompiledPrompt');
    }

    return `import type { ${types.join(', ')} } from 'prompt-grimoire/runtime';`;
  }

  protected static emitEntryDeclaration(
    { binding, definition }: CompiledPromptEntry,
    inputType: string,
    outputType?: string,
  ): string[] {
    const { name, version } = definition;
    const baseType =
      outputType !== undefined
        ? `StructuredCompiledPrompt<${inputType}, ${outputType}>`
        : `CompiledPrompt<${inputType}>`;

    return [
      `declare const ${binding}: ${baseType} & {`,
      `  readonly name: ${JSON.stringify(name)};`,
      `  readonly version: ${version};`,
      '};',
    ];
  }

  protected static formatJsDoc(description: string): string {
    const escaped = description.replaceAll('*/', '*\\/');
    const lines = escaped.replaceAll('\r\n', '\n').split('\n');

    if (lines.length === 1) {
      return `/** ${lines[0]} */`;
    }

    return ['/**', ...lines.map((line) => (line === '' ? ' *' : ` * ${line}`)), ' */'].join('\n');
  }

  protected static printType(shape: Shape | null): string {
    if (shape === null) {
      return 'unknown';
    }

    const baseType = PromptEmitter.printBaseType(shape);
    return shape.nullable ? `${baseType} | null` : baseType;
  }

  private static printBaseType(shape: Shape): string {
    switch (shape.kind) {
      case 'integer':
        return 'number';
      case 'string':
      case 'number':
      case 'boolean':
        return shape.kind;
      case 'enum':
        return shape.values.map((value) => JSON.stringify(value)).join(' | ');
      case 'array':
        return `Array<${PromptEmitter.printType(shape.item)}>`;
      case 'object': {
        const members = Object.entries(shape.fields).map(([name, field]) => {
          const fieldType = PromptEmitter.printType(field.shape);
          const optionalType = field.shape.nullable ? fieldType : `${fieldType} | null`;
          const property = field.optional ? `${name}?: ${optionalType}` : `${name}: ${fieldType}`;
          const doc =
            field.shape.description !== undefined ? `${PromptEmitter.formatJsDoc(field.shape.description)} ` : '';
          return `${doc}${property}`;
        });

        return members.length > 0 ? `{ ${members.join('; ')} }` : 'Record<string, never>';
      }
    }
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
    const { schema, output } = entry.definition;
    const lines = [
      PromptEmitter.emitRuntimeTypeImport([entry]),
      `export type Input = ${PromptEmitter.printType(schema)};`,
    ];
    let outputType: string | undefined;

    if (output) {
      outputType = 'Output';
      lines.push(`export type Output = ${PromptEmitter.printType(output)};`);
    }

    lines.push(...PromptEmitter.emitEntryDeclaration(entry, 'Input', outputType), `export default ${entry.binding};`);

    return lines.join('\n');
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
    const lines = [PromptEmitter.emitRuntimeTypeImport(entries)];

    for (const entry of entries) {
      const { schema, output } = entry.definition;
      const inputType = `${entry.typePrefix}Input`;
      let outputType: string | undefined;

      lines.push(`export type ${inputType} = ${PromptEmitter.printType(schema)};`);

      if (output) {
        outputType = `${entry.typePrefix}Output`;
        lines.push(`export type ${outputType} = ${PromptEmitter.printType(output)};`);
      }

      lines.push(
        ...PromptEmitter.emitEntryDeclaration(entry, inputType, outputType),
        `export { ${entry.binding} as ${entry.key} };`,
      );
    }

    const defaultMembers = entries.map(({ key, binding }) => `readonly ${key}: typeof ${binding}`);
    lines.push(`declare const prompts: { ${defaultMembers.join('; ')} };`, 'export default prompts;');

    return lines.join('\n');
  }
}
