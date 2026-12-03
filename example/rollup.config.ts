import grimoire from 'prompt-grimoire/rollup';
import { rollup } from 'rollup';

const bundle = await rollup({ input: 'src/main.ts', external: ['prompt-grimoire/runtime'], plugins: [grimoire()] });
try {
  await bundle.write({ file: 'dist/rollup.mjs', format: 'es' });
} finally {
  await bundle.close();
}
