import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { loadConfig } from './config';
import { generator } from './generator';

const USAGE_MESSAGE = 'Usage: prompt-grimoire generate [--config path]';

export async function main(args = process.argv.slice(2), cwd = process.cwd()): Promise<void> {
  try {
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: { config: { type: 'string' } },
    });

    if (positionals.length !== 1 || positionals[0] !== 'generate') {
      throw new Error(USAGE_MESSAGE);
    }

    const config = await loadConfig(values.config, cwd);

    await generator(config).generate();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

if (process.argv[1]) {
  try {
    if (realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
      await main();
    }
  } catch {
    // Ignore when argv[1] does not point to a file on disk (e.g. inline eval or test runners).
  }
}
