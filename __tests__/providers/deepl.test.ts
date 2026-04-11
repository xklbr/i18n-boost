import { describe, it, expect, vi, afterEach } from 'vitest';
import { DeepLProvider } from '../../src/providers/deepl.js';

function makeOkResponse(translations: Array<{ text: string }>) {
  return Promise.resolve(
    new Response(JSON.stringify({ translations }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

function makeErrorResponse(status: number, body = '') {
  return Promise.resolve(new Response(body, { status }));
}

describe('DeepLProvider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has name "deepl"', () => {
    const provider = new DeepLProvider('test-key:fx');
    expect(provider.name).toBe('deepl');
  });

  it('uses free tier endpoint when key ends with :fx', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Hola' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('my-key:fx');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api-free.deepl.com/v2/translate');
  });

  it('uses pro tier endpoint when key does not end with :fx', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Hola' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('my-pro-key');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [url] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.deepl.com/v2/translate');
  });

  it('sends correct Authorization header', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: 'Hola' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('my-key:fx');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('DeepL-Auth-Key my-key:fx');
  });

  it('sends source_lang as uppercase language code (no region)', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: 'Hola' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.source_lang).toBe('EN');
  });

  it('maps target locale en-US → EN-US', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: 'Hello' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({ texts: ['Hola'], sourceLocale: 'es-ES', targetLocale: 'en-US' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.target_lang).toBe('EN-US');
  });

  it('maps target locale en-GB → EN-GB', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: 'Hello' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({ texts: ['Hola'], sourceLocale: 'es-ES', targetLocale: 'en-GB' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.target_lang).toBe('EN-GB');
  });

  it('maps target locale pt-BR → PT-BR', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: 'Olá' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'pt-BR' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.target_lang).toBe('PT-BR');
  });

  it('maps target locale zh-CN → ZH-HANS', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: '你好' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'zh-CN' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.target_lang).toBe('ZH-HANS');
  });

  it('sends texts array in request body', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Hola' }, { text: 'Mundo' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.text).toEqual(['Hello', 'World']);
  });

  it('returns translated strings in correct order', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Hola' }, { text: 'Mundo' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    const result = await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola', 'Mundo']);
  });

  it('throws descriptive error on non-ok response', async () => {
    const mockFetch = vi.fn(() => makeErrorResponse(403, 'Forbidden'));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('bad-key:fx');
    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('DeepL API error 403');
  });

  it('sends tag_handling xml and ignore_tags i18n-boost', async () => {
    const mockFetch = vi.fn(() => makeOkResponse([{ text: 'Hola' }]));
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.tag_handling).toBe('xml');
    expect(body.ignore_tags).toEqual(['i18n-boost']);
  });

  it('wraps interpolation markers with <i18n-boost> tags before sending', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Hola <i18n-boost>{{name}}</i18n-boost>' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    await provider.translate({
      texts: ['Hello {{name}}'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.text).toEqual(['Hello <i18n-boost>{{name}}</i18n-boost>']);
  });

  it('strips <i18n-boost> wrapper from translated text to preserve interpolation markers', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Hola <i18n-boost>{{name}}</i18n-boost>, ¿cómo estás?' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    const result = await provider.translate({
      texts: ['Hello {{name}}, how are you?'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola {{name}}, ¿cómo estás?']);
  });

  it('preserves {variable} single-brace interpolation markers through translation', async () => {
    const mockFetch = vi.fn(() =>
      makeOkResponse([{ text: 'Tienes <i18n-boost>{count}</i18n-boost> mensajes' }])
    );
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    const result = await provider.translate({
      texts: ['You have {count} messages'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.text).toEqual(['You have <i18n-boost>{count}</i18n-boost> messages']);
    expect(result.translations).toEqual(['Tienes {count} mensajes']);
  });

  it('batches more than 50 texts into multiple requests', async () => {
    const texts = Array.from({ length: 55 }, (_, i) => `Text ${i}`);
    const translations1 = Array.from({ length: 50 }, (_, i) => `Trans ${i}`);
    const translations2 = Array.from({ length: 5 }, (_, i) => `Trans ${50 + i}`);

    let callCount = 0;
    const mockFetch = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return makeOkResponse(translations1.map((t) => ({ text: t })));
      }
      return makeOkResponse(translations2.map((t) => ({ text: t })));
    });
    vi.stubGlobal('fetch', mockFetch);

    const provider = new DeepLProvider('test-key:fx');
    const result = await provider.translate({
      texts,
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result.translations).toHaveLength(55);
    expect(result.translations[0]).toBe('Trans 0');
    expect(result.translations[54]).toBe('Trans 54');
  });
});
