import type { PromptOptions } from '@/config';

export function definePromptOptionsMock(initialData: Partial<PromptOptions> = {}): PromptOptions {
  return {
    root: 'app',
    outDir: 'compiled',
    include: '*.yml',
    ...initialData,
  } satisfies PromptOptions;
}
