import type { I18nBoostConfig } from '../../config/types.js';

export interface TransformContext {
  config: I18nBoostConfig;
  filePath: string;
}

export interface TransformResult {
  source: string;
  changed: boolean;
  replacements: number;
}

export interface TransformStrategy {
  transformFile(source: string, ctx: TransformContext): Promise<TransformResult>;
}
