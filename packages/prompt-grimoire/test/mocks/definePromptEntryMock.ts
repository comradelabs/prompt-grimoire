import type { PromptEntry } from '@/compiler';

export function defineEmptyPromptEntryMock(initialData: Partial<PromptEntry> = {}): PromptEntry {
  return {
    version: 1,
    name: 'Empty',
    variables: {},
    template: '',
    ...initialData,
  } satisfies PromptEntry;
}

export function definePromptEntryMock(initialData: Partial<PromptEntry> = {}): PromptEntry {
  return {
    version: 1,
    name: 'Report',
    variables: { title: 'string', rows: [{ id: 'number' }] },
    template: '{{title}}',
    ...initialData,
  } satisfies PromptEntry;
}
