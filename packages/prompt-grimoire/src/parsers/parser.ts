import type { ParsedPromptSource } from '../ir';

export interface PromptParser {
  readonly id: string;
  readonly extensions: readonly string[];
  parse(source: string): ParsedPromptSource;
}
