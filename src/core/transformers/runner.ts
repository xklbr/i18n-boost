import { readFile, writeFile } from 'node:fs/promises';
import type { I18nBoostConfig } from '../../config/types.js';
import type { TransformStrategy } from './types.js';
import { I18nextStrategy } from './i18next.js';
import { NextIntlServerStrategy } from './next-intl-server.js';
import { ReactI18nextStrategy } from './react-i18next.js';
import { NextIntlClientStrategy } from './next-intl-client.js';

export interface RunTransformOptions {
  config: I18nBoostConfig;
  filePaths: string[];
  cwd: string;
}

export interface RunTransformResult {
  filesChanged: number;
  totalReplacements: number;
}

function pickStrategy(config: I18nBoostConfig): TransformStrategy {
  switch (config.transform.importSource) {
    case 'react-i18next':    return new ReactI18nextStrategy();
    case 'next-intl/server': return new NextIntlServerStrategy();
    case 'next-intl':        return new NextIntlClientStrategy();
    default:                 return new I18nextStrategy();
  }
}

export async function runTransform(options: RunTransformOptions): Promise<RunTransformResult> {
  const { config, filePaths } = options;
  const strategy = pickStrategy(config);

  let filesChanged = 0;
  let totalReplacements = 0;

  for (const filePath of filePaths) {
    const source = await readFile(filePath, 'utf-8');
    const result = await strategy.transformFile(source, { config, filePath });

    if (result.changed) {
      await writeFile(filePath, result.source, 'utf-8');
      filesChanged++;
      totalReplacements += result.replacements;
    }
  }

  return { filesChanged, totalReplacements };
}
