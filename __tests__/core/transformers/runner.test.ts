import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { I18nBoostConfig } from '../../../src/config/types.js';

vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
}));

import * as fs from 'node:fs/promises';
import { runTransform } from '../../../src/core/transformers/runner.js';

const baseConfig: I18nBoostConfig = {
  type: 'frontend',
  sourceLocale: 'en-US',
  targetLocales: ['es-ES'],
  include: ['src/**/*.ts'],
  exclude: [],
  outputDir: 'locales',
  outputFormat: 'nested',
  preset: 'i18next',
  provider: { name: 'none' },
  transform: { enabled: true, importSource: 'i18next', functionName: 't' },
};

describe('runTransform', () => {
  beforeEach(() => {
    vi.mocked(fs.writeFile).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('reads each file path and writes back changed content', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('hello');\n`;
    vi.mocked(fs.readFile).mockResolvedValue(source as unknown as Buffer);

    const result = await runTransform({
      config: baseConfig,
      filePaths: ['/project/src/app.ts'],
      cwd: '/project',
    });

    expect(fs.readFile).toHaveBeenCalledWith('/project/src/app.ts', 'utf-8');
    expect(fs.writeFile).toHaveBeenCalledWith(
      '/project/src/app.ts',
      expect.stringContaining("t('hello')"),
      'utf-8',
    );
    expect(result.filesChanged).toBe(1);
    expect(result.totalReplacements).toBe(1);
  });

  it('skips writing file when no replacements made', async () => {
    const source = `import { t } from 'i18next';\nconst x = t('hello');\n`;
    vi.mocked(fs.readFile).mockResolvedValue(source as unknown as Buffer);

    const result = await runTransform({
      config: baseConfig,
      filePaths: ['/project/src/app.ts'],
      cwd: '/project',
    });

    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(result.filesChanged).toBe(0);
    expect(result.totalReplacements).toBe(0);
  });

  it('uses NextIntlServerStrategy for next-intl preset', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('hello');\n`;
    vi.mocked(fs.readFile).mockResolvedValue(source as unknown as Buffer);

    const nextIntlConfig: I18nBoostConfig = {
      ...baseConfig,
      preset: 'next-intl',
      transform: { enabled: true, importSource: 'next-intl/server', functionName: 'getTranslations' },
    };

    await runTransform({
      config: nextIntlConfig,
      filePaths: ['/project/src/page.ts'],
      cwd: '/project',
    });

    expect(fs.writeFile).toHaveBeenCalledWith(
      '/project/src/page.ts',
      expect.stringContaining("from 'next-intl/server'"),
      'utf-8',
    );
  });

  it('processes multiple files and aggregates stats', async () => {
    const changedSource = `import { tt } from 'i18n-boost/tt';\nconst x = tt('a');\n`;
    const unchangedSource = `import { t } from 'i18next';\nconst x = t('b');\n`;

    vi.mocked(fs.readFile)
      .mockResolvedValueOnce(changedSource as unknown as Buffer)
      .mockResolvedValueOnce(unchangedSource as unknown as Buffer);

    const result = await runTransform({
      config: baseConfig,
      filePaths: ['/project/src/a.ts', '/project/src/b.ts'],
      cwd: '/project',
    });

    expect(fs.writeFile).toHaveBeenCalledTimes(1);
    expect(result.filesChanged).toBe(1);
    expect(result.totalReplacements).toBe(1);
  });

  it('returns zero stats for empty file list', async () => {
    const result = await runTransform({
      config: baseConfig,
      filePaths: [],
      cwd: '/project',
    });

    expect(fs.readFile).not.toHaveBeenCalled();
    expect(result.filesChanged).toBe(0);
    expect(result.totalReplacements).toBe(0);
  });
});
