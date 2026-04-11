import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('node:fs/promises');
import * as nodeFsPromises from 'node:fs/promises';
import type { MockedFunction } from 'vitest';

import { handleSync, I18nHandlerError } from '../../src/server/handler.js';
import type { TranslationProvider } from '../../src/providers/types.js';

const mockedReadFile = nodeFsPromises.readFile as MockedFunction<typeof nodeFsPromises.readFile>;

function makeProvider(
  translationMap: Record<string, string> = {},
): TranslationProvider {
  return {
    name: 'mock',
    translate: vi.fn(async ({ texts }: { texts: string[] }) => ({
      translations: texts.map((t) => translationMap[t] ?? `[${t}]`),
    })),
  };
}

const BASE_OPTIONS = {
  localesDir: '/fake/locales',
  sourceLocale: 'en-US',
};

const BACKEND_KEYS = { 'users.error.notFound': 'User not found' };

beforeEach(() => {
  vi.clearAllMocks();
  // Default: backend en-US.json exists with BACKEND_KEYS
  mockedReadFile.mockResolvedValue(
    JSON.stringify(BACKEND_KEYS) as unknown as Buffer,
  );
});

describe('handleSync', () => {
  it('missing secret → 401', async () => {
    const provider = makeProvider();
    await expect(
      handleSync(
        { targetLocales: ['es-ES'] },
        { provider, ...BASE_OPTIONS, secret: 'my-secret', requestSecret: undefined },
      ),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(provider.translate).not.toHaveBeenCalled();
  });

  it('wrong secret → 401', async () => {
    const provider = makeProvider();
    await expect(
      handleSync(
        { targetLocales: ['es-ES'] },
        { provider, ...BASE_OPTIONS, secret: 'my-secret', requestSecret: 'wrong' },
      ),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('correct secret → passes through', async () => {
    const provider = makeProvider({ 'User not found': 'Usuario no encontrado' });
    const result = await handleSync(
      { targetLocales: ['es-ES'] },
      { provider, ...BASE_OPTIONS, secret: 'my-secret', requestSecret: 'my-secret' },
    );
    expect(result.sourceKeys).toEqual(BACKEND_KEYS);
    expect(result.locales['es-ES']).toBeDefined();
  });

  it('no secret configured → no header check', async () => {
    const provider = makeProvider();
    const result = await handleSync(
      { targetLocales: ['es-ES'] },
      { provider, ...BASE_OPTIONS },
    );
    expect(result.locales['es-ES']).toBeDefined();
  });

  it('invalid body (missing targetLocales) → 400', async () => {
    const provider = makeProvider();
    await expect(
      handleSync({}, { provider, ...BASE_OPTIONS }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(provider.translate).not.toHaveBeenCalled();
  });

  it('targetLocales not array → 400', async () => {
    const provider = makeProvider();
    await expect(
      handleSync({ targetLocales: 'es-ES' }, { provider, ...BASE_OPTIONS }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('frontendTexts not an object → 400', async () => {
    const provider = makeProvider();
    await expect(
      handleSync(
        { targetLocales: ['es-ES'], frontendTexts: 'bad' },
        { provider, ...BASE_OPTIONS },
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('valid request → returns sourceKeys from backend en-US.json', async () => {
    const provider = makeProvider();
    const result = await handleSync(
      { targetLocales: ['es-ES'] },
      { provider, ...BASE_OPTIONS },
    );
    expect(result.sourceKeys).toEqual(BACKEND_KEYS);
  });

  it('merges backend keys + frontendTexts, backend wins on collision', async () => {
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const provider = makeProvider();

    await handleSync(
      {
        targetLocales: ['es-ES'],
        frontendTexts: {
          'users.error.notFound': 'FRONT OVERRIDE', // collision
          'ui.submit': 'Submit',
        },
      },
      { provider, ...BASE_OPTIONS },
    );

    // provider.translate should be called with backend value (wins) + unique frontend key
    const call = (provider.translate as MockedFunction<typeof provider.translate>).mock.calls[0][0];
    expect(call.texts).toContain('User not found'); // backend wins
    expect(call.texts).toContain('Submit');
    expect(call.texts).not.toContain('FRONT OVERRIDE');

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('users.error.notFound'),
    );
  });

  it('translates to multiple target locales', async () => {
    const provider = makeProvider({
      'User not found': 'Usuario no encontrado',
    });
    const result = await handleSync(
      { targetLocales: ['es-ES', 'fr-FR'] },
      { provider, ...BASE_OPTIONS },
    );
    expect(result.locales['es-ES']).toBeDefined();
    expect(result.locales['fr-FR']).toBeDefined();
    expect(provider.translate).toHaveBeenCalledTimes(2);
  });

  it('provider throws → 500 with message', async () => {
    const provider: TranslationProvider = {
      name: 'failing',
      translate: vi.fn().mockRejectedValue(new Error('Provider down')),
    };
    await expect(
      handleSync({ targetLocales: ['es-ES'] }, { provider, ...BASE_OPTIONS }),
    ).rejects.toMatchObject({ statusCode: 500, message: expect.stringContaining('Provider down') });
  });

  it('missing backend locale file → treats as empty, translates frontend texts only', async () => {
    mockedReadFile.mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
    const provider = makeProvider({ Submit: 'Enviar' });

    const result = await handleSync(
      { targetLocales: ['es-ES'], frontendTexts: { 'ui.submit': 'Submit' } },
      { provider, ...BASE_OPTIONS },
    );
    expect(result.sourceKeys).toEqual({});
    expect(result.locales['es-ES']['ui.submit']).toBe('Enviar');
  });

  it('empty targetLocales → no translate calls, empty locales', async () => {
    const provider = makeProvider();
    const result = await handleSync(
      { targetLocales: [] },
      { provider, ...BASE_OPTIONS },
    );
    expect(result.locales).toEqual({});
    expect(provider.translate).not.toHaveBeenCalled();
  });
});
