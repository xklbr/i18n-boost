import { defineConfig } from 'tsup';

const esmExt = { js: '.mjs', dts: '.d.ts' };
const cjsExt = { js: '.cjs', dts: '.d.cts' };

export default defineConfig([
  {
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    external: ['@anthropic-ai/sdk', 'openai', 'express', 'fastify'],
    outExtension: ({ format }) => format === 'esm' ? esmExt : cjsExt
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    dts: false,
    minify: true,
    external: ['cac', 'fast-glob', 'picocolors', 'prompts', '@anthropic-ai/sdk', 'openai', 'express', 'fastify'],
    outExtension: () => esmExt
  },
  {
    entry: { tt: 'src/runtime/tt.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    minify: true,
    outExtension: ({ format }) => format === 'esm' ? esmExt : cjsExt
  },
  {
    entry: { 'server/index': 'src/server/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    external: ['express', 'fastify'],
    outExtension: ({ format }) => format === 'esm' ? esmExt : cjsExt
  },
  {
    entry: { 'setup/postinstall': 'src/setup/postinstall.ts' },
    format: ['cjs'],
    dts: false,
    minify: true,
    external: ['cac', 'fast-glob', 'picocolors', 'prompts'],
    outExtension: () => cjsExt
  }
]);
