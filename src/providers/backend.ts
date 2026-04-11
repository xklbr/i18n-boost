import type { TranslationProvider, TranslationRequest, TranslationResult, SyncRequest, SyncResult } from './types.js';
import type { ProviderConfig } from '../config/types.js';

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS = [1000, 2000, 4000];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deriveSyncUrl(translateUrl: string): string {
  // Replace last path segment with 'sync'
  // e.g. http://localhost:3001/api/i18n/translate → http://localhost:3001/api/i18n/sync
  const lastSlash = translateUrl.lastIndexOf('/');
  if (lastSlash === -1) return translateUrl + '/sync';
  return translateUrl.slice(0, lastSlash) + '/sync';
}

export class BackendProvider implements TranslationProvider {
  readonly name = 'backend';
  private readonly url: string;
  private readonly syncUrl: string;
  private readonly secret: string | undefined;

  constructor(config: ProviderConfig) {
    if (!config.url) {
      throw new Error("provider.url is required when provider.name is 'backend'");
    }
    this.url = config.url;
    this.syncUrl = deriveSyncUrl(config.url);
    this.secret = config.secret;

    if (
      this.secret &&
      this.url.startsWith('http://') &&
      !this.url.startsWith('http://localhost')
    ) {
      console.warn('[i18n-boost] Secret sent over plain HTTP — use HTTPS in production');
    }
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.secret !== undefined) {
      headers['x-i18n-secret'] = this.secret;
    }
    return headers;
  }

  private async postWithRetry<T>(url: string, body: string): Promise<T> {
    const headers = this.buildHeaders();
    let lastError: Error = new Error(`Backend failed after ${MAX_ATTEMPTS} attempts`);

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      let response: Response;

      try {
        response = await fetch(url, { method: 'POST', headers, body });
      } catch {
        throw new Error(
          `Cannot connect to backend at ${url}. Make sure the backend is running.`
        );
      }

      if (response.status === 401 || response.status === 403) {
        throw new Error(
          'Invalid i18n secret. Check x-i18n-secret matches the backend config.'
        );
      }

      if (response.status >= 500 && response.status < 600) {
        const text = await response.text();
        lastError = new Error(`Backend returned ${response.status}: ${text}`);
        if (attempt < MAX_ATTEMPTS - 1) {
          await delay(RETRY_DELAYS[attempt]);
        }
        continue;
      }

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Backend returned ${response.status}: ${text}`);
      }

      return (await response.json()) as T;
    }

    throw lastError;
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const body = JSON.stringify({
      texts: request.texts,
      sourceLocale: request.sourceLocale,
      targetLocale: request.targetLocale,
    });

    const data = await this.postWithRetry<{ translations: unknown }>(this.url, body);

    if (!Array.isArray(data.translations)) {
      throw new Error(
        `Backend response missing translations array: expected ${request.texts.length} item(s)`
      );
    }
    if (data.translations.length !== request.texts.length) {
      throw new Error(
        `Backend response translations count mismatch: expected ${request.texts.length}, got ${data.translations.length}`
      );
    }

    return { translations: data.translations as string[] };
  }

  async sync(request: SyncRequest): Promise<SyncResult> {
    const body = JSON.stringify({
      targetLocales: request.targetLocales,
      frontendTexts: request.frontendTexts,
    });

    const data = await this.postWithRetry<{
      sourceKeys: unknown;
      locales: unknown;
    }>(this.syncUrl, body);

    if (typeof data.sourceKeys !== 'object' || data.sourceKeys === null || Array.isArray(data.sourceKeys)) {
      throw new Error('Backend sync response missing sourceKeys object');
    }
    if (typeof data.locales !== 'object' || data.locales === null || Array.isArray(data.locales)) {
      throw new Error('Backend sync response missing locales object');
    }

    return {
      sourceKeys: data.sourceKeys as Record<string, string>,
      locales: data.locales as Record<string, Record<string, string>>,
    };
  }
}
