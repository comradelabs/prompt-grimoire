import { createUnplugin } from 'unplugin';

import type { Generator, PromptOptions } from './generator';

import { generator } from './generator';

export const plugin = createUnplugin<PromptOptions | undefined>((options) => {
  let instance: Generator | undefined;

  return {
    name: 'prompt-grimoire',
    enforce: 'pre',
    vite: {
      configResolved(config) {
        instance = generator(options, config.root);
      },
    },
    esbuild: {
      loader: 'js',
      config(build) {
        instance = generator(options, build.absWorkingDir);
      },
    },
    rolldown: {
      options(inputOptions) {
        instance = generator(options, inputOptions.cwd);
      },
    },
    webpack(compiler) {
      instance = generator(options, compiler.context);
    },
    rspack(compiler) {
      instance = generator(options, compiler.context);
    },
    rsbuild: {
      setup(api) {
        instance = generator(options, api.context.rootPath);
      },
    },
    farm: {
      configResolved(config) {
        instance = generator(options, config.root);
      },
    },
    bun: { loader: 'js' },
    loadInclude(id) {
      instance ??= generator(options);
      return instance.matches(id);
    },
    async load(id) {
      instance ??= generator(options);
      if (!instance.matches(id)) return;

      this.addWatchFile(id);
      const result = await instance.emit(id);

      return result.code;
    },
  };
});
