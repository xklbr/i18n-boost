import { describe, it, expect, vi, afterEach } from 'vitest';
import { LibreTranslateProvider } from '../../src/providers/libre-translate.js';

function makeOkResponse(translatedText: string) {
  return Promise.resolve(
    new Response(JSON.stringify({ translatedText }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

function makeErrorResponse(status: number, body = '') {
  return Promise.resolve(new Response(body, { status }));
}

describe('LibreTranslateProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has name "libre-translate"', () => {
    const provider = new LibreTranslateProvider();
    expect(provider.name).toBe('libre-translate');
  });

  it('uses default URL when none provided', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://libretranslate.com/translate');
  });

  it('appends /translate to base URL without path', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider('http://localhost:5000');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:5000/translate');
  });

  it('does not double-append /translate if already present', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider('http://localhost:5000/translate');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://localhost:5000/translate');
  });

  it('sends source and target as short language codes (no region)', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.source).toBe('en');
    expect(body.target).toBe('es');
  });

  it('sends text in q field of request', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.q).toBe('Hello');
  });

  it('returns translated strings in correct order', async () => {
    let callCount = 0;
    const mockFetch = vi.fn(() => {
      callCount++;
      return makeOkResponse(callCount === 1 ? 'Hola' : 'Mundo');
    });
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    const result = await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola', 'Mundo']);
  });

  it('makes one fetch per text', async () => {
    const mockFetch = vi.fn((_, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      return makeOkResponse(`translated:${body.q}`);
    });
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await provider.translate({
      texts: ['One', 'Two', 'Three'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('includes api_key in body when provided', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider('http://localhost:5000', 'my-api-key');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.api_key).toBe('my-api-key');
  });

  it('does not include api_key in body when not provided', async () => {
    const mockFetch = vi.fn(() => makeOkResponse('Hola'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.api_key).toBeUndefined();
  });

  it('throws descriptive error on non-ok response', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(403, 'API key required'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('LibreTranslate error 403');
  });

  it('throws if translatedText is missing in response', async () => {
    const mockFetch = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ other: 'field' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new LibreTranslateProvider();
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('LibreTranslate response missing translatedText field');
  });

  it('processes texts in chunks of 5 concurrently', async () => {
    const callOrder: string[] = [];
    const mockFetch = vi.fn((_, init: RequestInit) => {
      const body = JSON.parse(init.body as string);
      callOrder.push(body.q);
      return makeOkResponse(`trans:${body.q}`);
    });
    vi.stubGlobal('fetch', mockFetch);

    const texts = Array.from({ length: 7 }, (_, i) => `Text${i}`);
    const provider = new LibreTranslateProvider();
    const result = await provider.translate({
      texts,
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toHaveLength(7);
    expect(result.translations[0]).toBe('trans:Text0');
    expect(result.translations[6]).toBe('trans:Text6');
    expect(mockFetch).toHaveBeenCalledTimes(7);
  });
});
