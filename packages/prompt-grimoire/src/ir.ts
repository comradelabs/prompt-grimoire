import type { ObjectShape } from './shape';
import type { TemplateSpec } from './template';

export interface CompileResult {
  code: string;
  declaration: string;
}

export interface TemplateDefinition {
  name: string;
  version: number;
  schema: ObjectShape;
  output?: ObjectShape;
}

export interface CompiledPromptEntry {
  readonly binding: string;
  readonly definition: TemplateDefinition;
  readonly spec: TemplateSpec;
}

export interface NamedCompiledPromptEntry extends CompiledPromptEntry {
  readonly key: string;
  readonly typePrefix: string;
}

export interface SingleParsedPrompt {
  readonly mode: 'single';
  readonly entry: Record<string, unknown>;
}

export interface CollectionParsedPrompt {
  readonly mode: 'collection';
  readonly entries: Readonly<Record<string, unknown>>;
}

export type ParsedPromptSource = SingleParsedPrompt | CollectionParsedPrompt;
