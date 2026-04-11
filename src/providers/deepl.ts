import type { TranslationProvider, TranslationRequest, TranslationResult } from './types.js';

const DEEPL_TARGET_LANG_MAP: Record<string, string> = {
  'en-us': 'EN-US',
  'en-gb': 'EN-GB',
  'pt-br': 'PT-BR',
  'pt-pt': 'PT-PT',
  'zh-cn': 'ZH-HANS',
  'zh-tw': 'ZH-HANT',
  'zh-hans': 'ZH-HANS',
  'zh-hant': 'ZH-HANT',
};

function toDeepLSourceLang(locale: string): string {
  // DeepL source lang is just the language code, uppercase
  return locale.split('-')[0].toUpperCase();
}

function toDeepLTargetLang(locale: string): string {
  const lower = locale.toLowerCase();
  if (DEEPL_TARGET_LANG_MAP[lower]) {
    return DEEPL_TARGET_LANG_MAP[lower];
  }
  // Default: uppercase language code only
  return locale.split('-')[0].toUpperCase();
}

const BATCH_SIZE = 50;

function wrapInterpolation(text: string): string {
  return text.replace(/(\{\{-?\s*\w+\s*\}\}|\{[\w.]+\})/g, '<i18n-boost>$1</i18n-boost>');
}

function unwrapInterpolation(text: string): string {
  return text.replace(/<i18n-boost>(.*?)<\/i18n-boost>/g, '$1');
}

export class DeepLProvider implements TranslationProvider {
  readonly name = 'deepl';
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.baseUrl = apiKey.endsWith(':fx')
      ? 'https://api-free.deepl.com/v2/translate'
      : 'https://api.deepl.com/v2/translate';
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const sourceLang = toDeepLSourceLang(request.sourceLocale);
    const targetLang = toDeepLTargetLang(request.targetLocale);
    const results: string[] = [];

    for (let i = 0; i < request.texts.length; i += BATCH_SIZE) {
      const batch = request.texts.slice(i, i + BATCH_SIZE).map(wrapInterpolation);

      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Authorization': `DeepL-Auth-Key ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: batch,
          source_lang: sourceLang,
          target_lang: targetLang,
          tag_handling: 'xml',
          ignore_tags: ['i18n-boost'],
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`DeepL API error ${response.status}: ${error}`);
      }

      const data = await response.json() as { translations: Array<{ text: string }> };
      results.push(...data.translations.map((t) => unwrapInterpolation(t.text)));
    }

    return { translations: results };
  }
}
