import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';

declare module 'vitest' {
  export interface TestContext {
    tmpDir: string;
  }
}

beforeEach(async (context) => {
  context.tmpDir = await mkdtemp(path.join(tmpdir(), 'grimoire-test-'));
});

afterEach(async (context) => {
  if (context.tmpDir) {
    await rm(context.tmpDir, { recursive: true, force: true });
  }
});
