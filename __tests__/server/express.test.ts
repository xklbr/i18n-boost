import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('node:fs/promises');
import * as nodeFsPromises from 'node:fs/promises';
import type { MockedFunction } from 'vitest';

import { createI18nRouter } from '../../src/server/express.js';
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

function makeApp(provider: TranslationProvider, secret?: string) {
  const app = express();
  app.use(
    createI18nRouter({
      provider,
      secret,
      localesDir: '/fake/locales',
      sourceLocale: 'en-US',
    }),
  );
  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedReadFile.mockResolvedValue(
    JSON.stringify(BACKEND_KEYS) as unknown as Buffer,
  );
});

describe('Express adapter', () => {
  it('throws when NODE_ENV is production', () => {
    const original = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      expect(() => makeApp(makeProvider())).toThrow(/development-only/);
    } finally {
      process.env['NODE_ENV'] = original;
    }
  });

  it('throws when NODE_ENV is staging', () => {
    const original = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'staging';
    try {
      expect(() => makeApp(makeProvider())).toThrow(/development-only/);
    } finally {
      process.env['NODE_ENV'] = original;
    }
  });

  it('POST /sync with valid body → 200 + sourceKeys + locales', async () => {
    const app = makeApp(makeProvider());
    const res = await request(app)
      .post('/sync')
      .send({ targetLocales: ['es-ES'] });

    expect(res.status).toBe(200);
    expect(res.body.sourceKeys).toEqual(BACKEND_KEYS);
    expect(res.body.locales['es-ES']).toBeDefined();
  });

  it('POST /sync without secret header when secret configured → 401', async () => {
    const app = makeApp(makeProvider(), 'my-secret');
    const res = await request(app)
      .post('/sync')
      .send({ targetLocales: ['es-ES'] });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
  });

  it('POST /sync with wrong secret → 401', async () => {
    const app = makeApp(makeProvider(), 'my-secret');
    const res = await request(app)
      .post('/sync')
      .set('x-i18n-secret', 'wrong-secret')
      .send({ targetLocales: ['es-ES'] });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
  });

  it('POST /sync with correct secret → 200', async () => {
    const app = makeApp(makeProvider(), 'my-secret');
    const res = await request(app)
      .post('/sync')
      .set('x-i18n-secret', 'my-secret')
      .send({ targetLocales: ['es-ES'] });

    expect(res.status).toBe(200);
    expect(res.body.sourceKeys).toEqual(BACKEND_KEYS);
  });

  it('POST /sync with missing targetLocales → 400', async () => {
    const app = makeApp(makeProvider());
    const res = await request(app).post('/sync').send({});

    expect(res.status).toBe(400);
  });

  it('POST /sync with empty targetLocales → 200 with empty locales', async () => {
    const app = makeApp(makeProvider());
    const res = await request(app)
      .post('/sync')
      .send({ targetLocales: [] });

    expect(res.status).toBe(200);
    expect(res.body.locales).toEqual({});
  });

  it('POST /sync with too many targetLocales → 400', async () => {
    const app = makeApp(makeProvider());
    const tooMany = Array.from({ length: 31 }, (_, i) => `en-US`);
    const res = await request(app)
      .post('/sync')
      .send({ targetLocales: tooMany });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Too many targetLocales/);
  });

  it('POST /sync with too many frontendTexts keys → 400', async () => {
    const app = makeApp(makeProvider());
    const bigTexts: Record<string, string> = {};
    for (let i = 0; i < 5001; i++) bigTexts[`key.${i}`] = `value ${i}`;
    const res = await request(app)
      .post('/sync')
      .send({ targetLocales: [], frontendTexts: bigTexts });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Too many frontendTexts keys/);
  });

  it('POST /sync with invalid locale format → 400', async () => {
    const app = makeApp(makeProvider());
    const res = await request(app)
      .post('/sync')
      .send({ targetLocales: ['not-a-locale!'] });

    expect(res.status).toBe(400);
  });
});
