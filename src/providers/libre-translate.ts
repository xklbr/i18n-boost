import type { TranslationProvider, TranslationRequest, TranslationResult } from './types.js';

const CONCURRENCY = 5;

function toLibreLang(locale: string): string {
  // LibreTranslate uses short language codes: en, es, pt, etc.
  return locale.split('-')[0].toLowerCase();
}

export class LibreTranslateProvider implements TranslationProvider {
  readonly name = 'libre-translate';
  private readonly apiUrl: string;
  private readonly apiKey: string | undefined;

  constructor(apiUrl = 'https://libretranslate.com/translate', apiKey?: string) {
    // Normalize: if apiUrl has no path or ends with just host, append /translate
    const normalized = apiUrl.endsWith('/translate')
      ? apiUrl
      : apiUrl.replace(/\/$/, '') + '/translate';
    this.apiUrl = normalized;
    this.apiKey = apiKey;
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const source = toLibreLang(request.sourceLocale);
    const target = toLibreLang(request.targetLocale);
    const results: string[] = new Array(request.texts.length);

    for (let i = 0; i < request.texts.length; i += CONCURRENCY) {
      const chunk = request.texts.slice(i, i + CONCURRENCY);
      const chunkResults = await Promise.all(
        chunk.map((text) => this.translateOne(text, source, target))
      );
      chunkResults.forEach((r, j) => { results[i + j] = r; });
    }

    return { translations: results };
  }

  private async translateOne(text: string, source: string, target: string): Promise<string> {
    const body: Record<string, string> = {
      q: text,
      source,
      target,
      format: 'text',
    };
    if (this.apiKey !== undefined) {
      body['api_key'] = this.apiKey;
    }

    const response = await fetch(this.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`LibreTranslate error ${response.status}: ${await response.text()}`);
    }

    const data = await response.json() as { translatedText?: string };
    if (data.translatedText === undefined) {
      throw new Error('LibreTranslate response missing translatedText field');
    }
    return data.translatedText;
  }
}
