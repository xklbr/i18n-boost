import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BackendProvider } from '../../src/providers/backend.js';
import type { ProviderConfig } from '../../src/config/types.js';

const BASE_URL = 'http://localhost:4000/translate';

function makeConfig(overrides: Partial<ProviderConfig> = {}): ProviderConfig {
  return { name: 'backend', url: BASE_URL, ...overrides };
}

function makeOkResponse(translations: string[]) {
  return Promise.resolve(
    new Response(JSON.stringify({ translations }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

function makeErrorResponse(status: number, body = '') {
  return Promise.resolve(
    new Response(body, { status })
  );
}

describe('BackendProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // --- Constructor ---

  it('throws if config.url is missing', () => {
    expect(() => new BackendProvider({ name: 'backend' })).toThrow(
      "provider.url is required when provider.name is 'backend'"
    );
  });

  it('does not throw when url is provided', () => {
    expect(() => new BackendProvider(makeConfig())).not.toThrow();
  });

  it('warns when secret is set and URL is non-localhost HTTP', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    new BackendProvider({ name: 'backend', url: 'http://example.com/translate', secret: 'secret' });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Secret sent over plain HTTP'),
    );
  });

  it('does NOT warn for localhost HTTP with secret', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    new BackendProvider(makeConfig({ secret: 'secret' })); // localhost URL
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('has name "backend"', () => {
    const provider = new BackendProvider(makeConfig());
    expect(provider.name).toBe('backend');
  });

  // --- HTTP request shape ---

  it('POSTs to the configured URL with correct JSON body', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse(['Hola', 'Mundo'])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(BASE_URL);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });
  });

  it('includes Content-Type: application/json header', async () => {
    const mockFetch = vi.fn(() => makeOkResponse(['Hola']));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
  });

  it('sends x-i18n-secret header when secret is configured', async () => {
    const mockFetch = vi.fn(() => makeOkResponse(['Hola']));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig({ secret: 'my-secret' }));
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['x-i18n-secret']).toBe('my-secret');
  });

  it('does NOT send x-i18n-secret header when no secret configured', async () => {
    const mockFetch = vi.fn(() => makeOkResponse(['Hola']));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['x-i18n-secret']).toBeUndefined();
  });

  // --- Success ---

  it('returns translations array from a successful response', async () => {
    const mockFetch = vi.fn(() => makeOkResponse(['Hola', 'Mundo']));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    const result = await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola', 'Mundo']);
  });

  // --- Auth errors ---

  it('throws descriptive error on 401', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(401));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig({ secret: 'bad-secret' }));
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Invalid i18n secret. Check x-i18n-secret matches the backend config.');
  });

  it('throws descriptive error on 403', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(403));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig({ secret: 'bad-secret' }));
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Invalid i18n secret. Check x-i18n-secret matches the backend config.');
  });

  // --- Retry on 5xx ---

  it('retries up to 3 times on 5xx then throws', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(500, 'Internal Server Error'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    const translatePromise = provider.translate({
      texts: ['Hello'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    // Run timers and await the rejection together to avoid unhandled rejection
    await expect(
      Promise.all([translatePromise, vi.runAllTimersAsync()])
    ).rejects.toThrow('Backend returned 500');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('uses exponential backoff delays (1s/2s) between retry attempts', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(500, 'error'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    // Capture the rejection immediately to prevent unhandled-rejection warnings
    // while we advance timers in steps below.
    let caughtError: Error | undefined;
    const done = provider
      .translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
      .catch((e: Error) => { caughtError = e; });

    // Flush initial microtasks so first fetch completes and hits delay(1000)
    await vi.advanceTimersByTimeAsync(0);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 999ms: second attempt should NOT have fired yet (delay is 1000ms)
    await vi.advanceTimersByTimeAsync(999);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 1ms more (total 1000ms): second attempt fires
    await vi.advanceTimersByTimeAsync(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // 1999ms more: third attempt should NOT have fired yet (delay is 2000ms)
    await vi.advanceTimersByTimeAsync(1999);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // 1ms more (total 2000ms after 2nd): third attempt fires
    await vi.advanceTimersByTimeAsync(1);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    await done;
    expect(caughtError?.message).toContain('Backend returned 500');
  });

  it('succeeds after two 500s then a 200', async () => {
    let callCount = 0;
    const mockFetch = vi.fn(() => {
      callCount++;
      if (callCount < 3) return makeErrorResponse(500, 'error');
      return makeOkResponse(['Hola']);
    });
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    const translatePromise = provider.translate({
      texts: ['Hello'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    const [result] = await Promise.all([translatePromise, vi.runAllTimersAsync()]);
    expect(result.translations).toEqual(['Hola']);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  // --- Network error ---

  it('throws descriptive error on network failure', async () => {
    const mockFetch = vi.fn(() => Promise.reject(new Error('ECONNREFUSED')));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow(`Cannot connect to backend at ${BASE_URL}. Make sure the backend is running.`);
  });

  // --- Response validation ---

  it('throws when response translations.length !== texts.length', async () => {
    const mockFetch = vi.fn(() => makeOkResponse(['Hola', 'Extra']));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('translations count mismatch: expected 1, got 2');
  });

  it('throws when response is missing translations field', async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ other: 'field' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('missing translations array');
  });

  it('throws on non-2xx non-5xx non-401/403 status', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(422, 'Unprocessable Entity'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Backend returned 422');
  });

  // --- sync() method ---

  it('derives sync URL by replacing last path segment with "sync"', async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ sourceKeys: {}, locales: {} }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await provider.sync({ targetLocales: ['es-ES'], frontendTexts: {} });

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:4000/sync');
  });

  it('POSTs { targetLocales, frontendTexts } to sync URL', async () => {
    const syncBody = {
      sourceKeys: { 'err.notFound': 'Not found' },
      locales: { 'es-ES': { 'err.notFound': 'No encontrado', 'ui.submit': 'Enviar' } },
    };
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(syncBody), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    const result = await provider.sync({
      targetLocales: ['es-ES'],
      frontendTexts: { 'ui.submit': 'Submit' },
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      targetLocales: ['es-ES'],
      frontendTexts: { 'ui.submit': 'Submit' },
    });
    expect(result.sourceKeys).toEqual(syncBody.sourceKeys);
    expect(result.locales).toEqual(syncBody.locales);
  });

  it('sync() includes x-i18n-secret header when configured', async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ sourceKeys: {}, locales: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig({ secret: 'my-secret' }));
    await provider.sync({ targetLocales: [], frontendTexts: {} });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['x-i18n-secret']).toBe('my-secret');
  });

  it('sync() throws when response missing sourceKeys', async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ locales: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await expect(
      provider.sync({ targetLocales: ['es-ES'], frontendTexts: {} }),
    ).rejects.toThrow('missing sourceKeys object');
  });

  it('sync() throws when response missing locales', async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ sourceKeys: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    await expect(
      provider.sync({ targetLocales: ['es-ES'], frontendTexts: {} }),
    ).rejects.toThrow('missing locales object');
  });

  it('sync() retries on 500 with same logic as translate()', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(500, 'error'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new BackendProvider(makeConfig());
    const syncPromise = provider.sync({ targetLocales: ['es-ES'], frontendTexts: {} });

    await expect(
      Promise.all([syncPromise, vi.runAllTimersAsync()])
    ).rejects.toThrow('Backend returned 500');
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
});
