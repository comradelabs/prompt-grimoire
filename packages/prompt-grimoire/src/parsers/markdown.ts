import { parse as parseYaml } from 'yaml';

import type { SingleParsedPrompt } from '../ir';
import type { PromptParser } from './parser';

export class MarkdownParser implements PromptParser {
  private static readonly OPENING_FENCE = /^---[ \t]*(?:\n|$)/;
  private static readonly CLOSING_FENCE = /(?:^|\n)---[ \t]*(?:\n|$)/;

  readonly id = 'markdown';
  readonly extensions = ['.md'] as const;

  parse(source: string): SingleParsedPrompt {
    const { frontmatter, body } = MarkdownParser.splitFrontmatter(source);

    if (Object.hasOwn(frontmatter, 'template')) {
      throw new Error('Frontmatter must not define "template"; use the Markdown body instead');
    }

    return {
      mode: 'single',
      entry: { ...frontmatter, template: body.trim() },
    };
  }

  private static splitFrontmatter(source: string): { frontmatter: Record<string, unknown>; body: string } {
    const withoutBom = source.startsWith('\uFEFF') ? source.slice(1) : source;
    const normalized = withoutBom.replaceAll('\r\n', '\n');
    const openMatch = MarkdownParser.OPENING_FENCE.exec(normalized);

    if (!openMatch) {
      throw new Error('Missing YAML frontmatter');
    }

    const afterOpen = normalized.slice(openMatch[0].length);
    const closeMatch = MarkdownParser.CLOSING_FENCE.exec(afterOpen);

    if (!closeMatch) {
      throw new Error('Unclosed YAML frontmatter');
    }

    const frontmatterSource = afterOpen.slice(0, closeMatch.index);
    const body = afterOpen.slice(closeMatch.index + closeMatch[0].length);

    return { frontmatter: MarkdownParser.parseFrontmatter(frontmatterSource), body };
  }

  private static parseFrontmatter(source: string): Record<string, unknown> {
    if (source.trim() === '') {
      return {};
    }

    const parsed: unknown = parseYaml(source);

    if (parsed === null || parsed === undefined) {
      return {};
    }

    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('YAML frontmatter must be a mapping object');
    }

    return parsed as Record<string, unknown>;
  }
}
