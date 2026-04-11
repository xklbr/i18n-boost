import type { TranslationProvider } from '../providers/types.js';

export interface I18nHandlerOptions {
  provider: TranslationProvider;
  secret?: string;
  localesDir: string;
  sourceLocale: string;
}

export interface BackendSyncRequest {
  targetLocales: string[];
  frontendTexts?: Record<string, string>;
}

export interface BackendSyncResponse {
  sourceKeys: Record<string, string>;
  locales: Record<string, Record<string, string>>;
}
