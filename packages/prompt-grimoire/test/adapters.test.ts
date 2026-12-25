import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const EXAMPLE_DIR = fileURLToPath(new URL('../../../example/', import.meta.url));
const EXPECTED_OUTPUT = [
  'Design review',
  '- Ada',
  '- Lin',
  '',
  'object',
  'Focus on clean layering and zero-wrapper types. (architect, 2 actions)',
  '# Follow-up',
  '',
  'Summarize key decisions.',
  'object',
  'Approved the structured output schema. (positive, 2 actions)',
].join('\n');

describe('Adapters', () => {
  it.each([
    ['rollup', 'rollup.mjs'],
    ['webpack', 'webpack.cjs'],
    ['rspack', 'rspack.cjs'],
    ['rsbuild', 'rsbuild/main.js'],
    ['farm', 'farm/main.js'],
  ])(
    'should build and render the example with %s',
    (adapter, output) => {
      execFileSync(process.execPath, [adapter === 'farm' ? 'farm.build.ts' : `${adapter}.config.ts`], {
        cwd: EXAMPLE_DIR,
      });

      const result = execFileSync(process.execPath, [`dist/${output}`], { cwd: EXAMPLE_DIR, encoding: 'utf8' });
      expect(result.trimEnd()).toBe(EXPECTED_OUTPUT);
    },
    30000,
  );

  it.skipIf(spawnSync('bun', ['--version']).status !== 0)('should build and render the example with Bun', () => {
    execFileSync('bun', ['bun.config.ts'], { cwd: EXAMPLE_DIR });

    const result = execFileSync('bun', ['dist/bun/main.js'], { cwd: EXAMPLE_DIR, encoding: 'utf8' });
    expect(result.trimEnd()).toBe(EXPECTED_OUTPUT);
  });
});
