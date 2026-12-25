import { parse as parseYaml } from 'yaml';
import { z } from 'zod/mini';

import type { CollectionParsedPrompt } from '../ir';
import type { PromptParser } from './parser';

export class YamlParser implements PromptParser {
  private static readonly documentSchema = z.record(z.string(), z.unknown());

  readonly id = 'yaml';
  readonly extensions = ['.yml', '.yaml'] as const;

  parse(source: string): CollectionParsedPrompt {
    return {
      mode: 'collection',
      entries: YamlParser.documentSchema.parse(parseYaml(source)),
    };
  }
}
