import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('node:fs/promises');
import * as nodeFsPromises from 'node:fs/promises';
import type { MockedFunction } from 'vitest';

import { createI18nPlugin } from '../../src/server/fastify.js';
import type { TranslationProvider } from '../../src/providers/types.js';

const mockedReadFile = nodeFsPromises.readFile as MockedFunction<typeof nodeFsPromises.readFile>;

const BACKEND_KEYS = { 'users.error.notFound': 'User not found' };

function makeProvider(): TranslationProvider {
  return {
    name: 'mock',
    translate: vi.fn(async ({ texts }: { texts: string[] }) => ({
      translations: texts.map((t) => `[${t}]`),
    })),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedReadFile.mockResolvedValue(
    JSON.stringify(BACKEND_KEYS) as unknown as Buffer,
  );
});

describe('Fastify adapter', () => {
  it('throws when NODE_ENV is production', () => {
    const original = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      expect(() =>
        createI18nPlugin({ provider: makeProvider(), localesDir: '/fake', sourceLocale: 'en-US' }),
      ).toThrow(/development-only/);
    } finally {
      process.env['NODE_ENV'] = original;
    }
  });

  it('throws when NODE_ENV is staging', () => {
    const original = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'staging';
    try {
      expect(() =>
        createI18nPlugin({ provider: makeProvider(), localesDir: '/fake', sourceLocale: 'en-US' }),
      ).toThrow(/development-only/);
    } finally {
      process.env['NODE_ENV'] = original;
    }
  });

  it('POST /sync with valid body → 200 + sourceKeys + locales', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: { targetLocales: ['es-ES'] },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().sourceKeys).toEqual(BACKEND_KEYS);
    expect(res.json().locales['es-ES']).toBeDefined();
  });

  it('POST /sync with missing secret header → 401', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        secret: 'correct-secret',
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: { targetLocales: ['es-ES'] },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('POST /sync with wrong secret → 401', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        secret: 'correct-secret',
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      headers: { 'x-i18n-secret': 'wrong-secret' },
      payload: { targetLocales: ['es-ES'] },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('POST /sync with missing targetLocales → 400', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });

  it('POST /sync with empty targetLocales → 200 with empty locales', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: { targetLocales: [] },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().locales).toEqual({});
  });

  it('POST /sync with too many targetLocales → 400', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const tooMany = Array.from({ length: 31 }, () => `en-US`);
    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: { targetLocales: tooMany },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Too many targetLocales/);
  });

  it('POST /sync with too many frontendTexts keys → 400', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const bigTexts: Record<string, string> = {};
    for (let i = 0; i < 5001; i++) bigTexts[`key.${i}`] = `value ${i}`;
    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: { targetLocales: [], frontendTexts: bigTexts },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Too many frontendTexts keys/);
  });

  it('POST /sync with invalid locale format → 400', async () => {
    const fastify = Fastify();
    await fastify.register(
      createI18nPlugin({
        provider: makeProvider(),
        localesDir: '/fake/locales',
        sourceLocale: 'en-US',
      }),
    );

    const res = await fastify.inject({
      method: 'POST',
      url: '/sync',
      payload: { targetLocales: ['not-a-locale!'] },
    });

    expect(res.statusCode).toBe(400);
  });
});
