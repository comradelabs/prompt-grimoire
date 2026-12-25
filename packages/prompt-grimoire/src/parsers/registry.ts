import path from 'node:path';

import type { PromptParser } from './parser';

import { MarkdownParser } from './markdown';
import { YamlParser } from './yaml';

export class ParserRegistry {
  private static readonly BARE_EXTENSION = /^\.[a-z0-9]+$/i;

  private readonly parsersByExtension: ReadonlyMap<string, PromptParser>;

  public readonly extensions: readonly string[];

  constructor(parsers: readonly PromptParser[]) {
    const declaredExtensions: string[] = [];
    const parsersByExtension = new Map<string, PromptParser>();

    for (const parser of parsers) {
      if (parser.extensions.length === 0) {
        throw new Error(`Parser "${parser.id}" must declare at least one extension`);
      }

      for (const extension of parser.extensions) {
        if (!ParserRegistry.BARE_EXTENSION.test(extension)) {
          throw new Error(`Invalid parser extension "${extension}" in parser "${parser.id}"`);
        }

        const normalized = extension.toLowerCase();

        if (parsersByExtension.has(normalized)) {
          throw new Error(`Duplicate parser extension "${extension}"`);
        }

        parsersByExtension.set(normalized, parser);
        declaredExtensions.push(extension);
      }
    }

    this.extensions = Object.freeze(declaredExtensions);
    this.parsersByExtension = parsersByExtension;
  }

  static createDefault(): ParserRegistry {
    return new ParserRegistry([new YamlParser(), new MarkdownParser()]);
  }

  resolve(filename: string): PromptParser | undefined {
    const extension = path.extname(filename.replaceAll('\\', '/')).toLowerCase();
    return this.parsersByExtension.get(extension);
  }
}

export const defaultParserRegistry = ParserRegistry.createDefault();
