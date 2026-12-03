import type { PromptDocument } from '@/compiler';

import { definePromptEntryMock } from './definePromptEntryMock';

export function definePromptDocumentMock(initialData: PromptDocument = {}): PromptDocument {
  return {
    entry: definePromptEntryMock(),
    ...initialData,
  } satisfies PromptDocument;
}
