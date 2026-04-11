export interface TranslationRequest {
  texts: string[];
  sourceLocale: string;
  targetLocale: string;
}

export interface TranslationResult {
  translations: string[];
}

export interface SyncRequest {
  targetLocales: string[];
  frontendTexts: Record<string, string>;
}

export interface SyncResult {
  sourceKeys: Record<string, string>;
  locales: Record<string, Record<string, string>>;
}

export interface TranslationProvider {
  name: string;
  translate(request: TranslationRequest): Promise<TranslationResult>;
  sync?(request: SyncRequest): Promise<SyncResult>;
}
