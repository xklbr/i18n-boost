/**
 * generator.test.ts
 * TDD test suite for src/core/generator.ts
 * All filesystem I/O is mocked via vi.mock('node:fs/promises').
 * Provider calls use vi.fn() mocks — no real network.
 * Output is always flat JSON.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { MockedFunction } from 'vitest';

// We must mock fs BEFORE importing the generator so the module receives the mock.
vi.mock('node:fs/promises');

import * as fs from 'node:fs/promises';
import { generate, type GenerateOptions, type GenerateResult } from '../../src/core/generator';
import type { ScannedEntry } from '../../src/core/scanner';
import type { I18nBoostConfig } from '../../src/config/types';
import type { TranslationProvider, SyncRequest, SyncResult } from '../../src/providers/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(overrides: Partial<I18nBoostConfig> = {}): I18nBoostConfig {
  return {
    type: 'frontend',
    sourceLocale: 'en-US',
    targetLocales: [],
    include: ['src/**/*.{ts,tsx}'],
    exclude: [],
    outputDir: '/fake/locales',
    preset: 'i18next',
    provider: { name: 'none' },
    transform: { enabled: false, importSource: 'i18next', functionName: 't' },
    ...overrides,
  };
}

function makeEntry(
  key: string,
  generatedText: string,
  filePath = '/fake/src/app.tsx',
): ScannedEntry {
  return { key, defaultText: undefined, generatedText, filePath, line: 1, column: 1 };
}

function makeProvider(translations: Record<string, string> = {}): TranslationProvider {
  return {
    name: 'mock',
    translate: vi.fn(async ({ texts }: { texts: string[] }) => ({
      translations: texts.map((t) => translations[t] ?? `[translated] ${t}`),
    })),
  };
}

function makeSyncProvider(syncResult: SyncResult): TranslationProvider {
  return {
    name: 'mock-sync',
    translate: vi.fn().mockRejectedValue(new Error('translate should not be called')),
    sync: vi.fn(async (_req: SyncRequest) => syncResult),
  };
}

// Cast the mocked fs functions
const mockedReadFile = fs.readFile as MockedFunction<typeof fs.readFile>;
const mockedWriteFile = fs.writeFile as MockedFunction<typeof fs.writeFile>;
const mockedMkdir = fs.mkdir as MockedFunction<typeof fs.mkdir>;

beforeEach(() => {
  vi.clearAllMocks();
  // Default: all reads throw ENOENT (no existing files)
  mockedReadFile.mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
  mockedWriteFile.mockResolvedValue(undefined);
  mockedMkdir.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Scenario 1: Dry run returns result without writing files
// ---------------------------------------------------------------------------
describe('Scenario 1: dry run returns result without writing files', () => {
  it('returns GenerateResult with added keys but does not call fs.writeFile', async () => {
    const config = makeConfig({ targetLocales: [] });
    const scannedEntries = [makeEntry('auth.login.title', 'Login')];
    const provider = makeProvider();

    const options: GenerateOptions = {
      config,
      scannedEntries,
      provider,
      cwd: '/fake',
      dryRun: true,
    };

    const result: GenerateResult = await generate(options);

    expect(result).toBeDefined();
    expect(result.added).toContain('auth.login.title');
    expect(result.dryRun).toBe(true);
    expect(result.localesWritten).toEqual([]);

    expect(mockedWriteFile).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Scenario 2: New source locale file created (flat output)
// ---------------------------------------------------------------------------
describe('Scenario 2: new source locale file created', () => {
  it('creates en-US.json with flat keys from 2 entries, result.added has both keys', async () => {
    const config = makeConfig({ targetLocales: [] });
    const scannedEntries = [
      makeEntry('auth.login.title', 'Login'),
      makeEntry('auth.login.subtitle', 'Welcome back'),
    ];
    const provider = makeProvider();

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.added).toContain('auth.login.title');
    expect(result.added).toContain('auth.login.subtitle');
    expect(result.updated).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.localesWritten).toContain('en-US');

    const calls = mockedWriteFile.mock.calls;
    const sourceCall = calls.find((c) => String(c[0]).endsWith('en-US.json'));
    expect(sourceCall).toBeDefined();

    const written = JSON.parse(sourceCall![1] as string);
    // Always flat
    expect(written).toEqual({
      'auth.login.title': 'Login',
      'auth.login.subtitle': 'Welcome back',
    });
  });
});

// ---------------------------------------------------------------------------
// Scenario 3: New target locale translated (flat output)
// ---------------------------------------------------------------------------
describe('Scenario 3: new target locale translated', () => {
  it('creates es-ES.json with flat translated values, result.localesWritten includes es-ES', async () => {
    const config = makeConfig({ targetLocales: ['es-ES'] });
    const scannedEntries = [
      makeEntry('auth.login.title', 'Login'),
      makeEntry('auth.login.subtitle', 'Welcome back'),
    ];
    const provider = makeProvider({
      Login: 'Iniciar sesión',
      'Welcome back': 'Bienvenido de vuelta',
    });

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.added).toContain('auth.login.title');
    expect(result.added).toContain('auth.login.subtitle');
    expect(result.localesWritten).toContain('en-US');
    expect(result.localesWritten).toContain('es-ES');

    const calls = mockedWriteFile.mock.calls;
    const targetCall = calls.find((c) => String(c[0]).endsWith('es-ES.json'));
    expect(targetCall).toBeDefined();

    const written = JSON.parse(targetCall![1] as string);
    expect(written).toEqual({
      'auth.login.title': 'Iniciar sesión',
      'auth.login.subtitle': 'Bienvenido de vuelta',
    });

    expect(provider.translate).toHaveBeenCalledTimes(1);
    expect((provider.translate as MockedFunction<typeof provider.translate>).mock.calls[0][0]).toMatchObject({
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
      texts: expect.arrayContaining(['Login', 'Welcome back']),
    });
  });
});

// ---------------------------------------------------------------------------
// Scenario 4: Manual edit preserved in source locale
// ---------------------------------------------------------------------------
describe('Scenario 4: manual edit preserved in source locale', () => {
  it('keeps user-edited "Sign in" when lastAutoValues had "Login"', async () => {
    const config = makeConfig({ targetLocales: [] });
    const scannedEntries = [makeEntry('auth.login', 'Login')];
    const provider = makeProvider();

    // Existing source locale file (flat): user changed "Login" → "Sign in"
    const existingSourceLocale = JSON.stringify({ 'auth.login': 'Sign in' });
    // Meta: the auto-generated value was "Login" (sourceHash matches hashString('Login'))
    const existingMeta = JSON.stringify({
      version: 1,
      entries: {
        'auth.login': {
          key: 'auth.login',
          sourceHash: '0d00e966', // hashString('Login')
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: {
            'en-US': 'Login',
          },
        },
      },
    });

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('en-US.json')) return existingSourceLocale;
      if (p.endsWith('.i18n-meta.json')) return existingMeta;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.skipped).toContain('auth.login');

    const calls = mockedWriteFile.mock.calls;
    const sourceCall = calls.find((c) => String(c[0]).endsWith('en-US.json'));
    expect(sourceCall).toBeDefined();
    const written = JSON.parse(sourceCall![1] as string);

    // User's "Sign in" should be preserved (flat key)
    expect(written['auth.login']).toBe('Sign in');
  });
});

// ---------------------------------------------------------------------------
// Scenario 5: Manual edit preserved in target locale
// ---------------------------------------------------------------------------
describe('Scenario 5: manual edit preserved in target locale', () => {
  it('keeps user-edited "Entrar" when lastAutoValues had "Iniciar sesión"', async () => {
    const config = makeConfig({ targetLocales: ['es-ES'] });
    const scannedEntries = [makeEntry('auth.login', 'Login')];
    const provider = makeProvider({ Login: 'Iniciar sesión' });

    // Flat locale files
    const existingSourceLocale = JSON.stringify({ 'auth.login': 'Login' });
    const existingTargetLocale = JSON.stringify({ 'auth.login': 'Entrar' });
    const existingMeta = JSON.stringify({
      version: 1,
      entries: {
        'auth.login': {
          key: 'auth.login',
          sourceHash: '0d00e966', // hashString('Login')
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: {
            'en-US': 'Login',
            'es-ES': 'Iniciar sesión',
          },
        },
      },
    });

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('en-US.json')) return existingSourceLocale;
      if (p.endsWith('es-ES.json')) return existingTargetLocale;
      if (p.endsWith('.i18n-meta.json')) return existingMeta;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.skipped).toContain('auth.login');

    const calls = mockedWriteFile.mock.calls;
    const targetCall = calls.find((c) => String(c[0]).endsWith('es-ES.json'));
    expect(targetCall).toBeDefined();
    const written = JSON.parse(targetCall![1] as string);

    // User's "Entrar" should be preserved
    expect(written['auth.login']).toBe('Entrar');

    // provider.translate should NOT have been called
    expect(provider.translate).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Scenario 6: Deleted key removed (result.removed has the key)
// ---------------------------------------------------------------------------
describe('Scenario 6: deleted key removed from output', () => {
  it('result.removed has auth.logout and it is omitted from written file', async () => {
    const config = makeConfig({ targetLocales: [] });
    const scannedEntries = [makeEntry('auth.login', 'Login')];
    const provider = makeProvider();

    // Flat: both keys in existing file
    const existingSourceLocale = JSON.stringify({
      'auth.login': 'Login',
      'auth.logout': 'Logout',
    });
    const existingMeta = JSON.stringify({
      version: 1,
      entries: {
        'auth.login': {
          key: 'auth.login',
          sourceHash: '0d00e966',
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: { 'en-US': 'Login' },
        },
        'auth.logout': {
          key: 'auth.logout',
          sourceHash: 'somehash1',
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: { 'en-US': 'Logout' },
        },
      },
    });

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('en-US.json')) return existingSourceLocale;
      if (p.endsWith('.i18n-meta.json')) return existingMeta;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.removed).toContain('auth.logout');
    expect(result.removed).not.toContain('auth.login');

    const calls = mockedWriteFile.mock.calls;
    const sourceCall = calls.find((c) => String(c[0]).endsWith('en-US.json'));
    expect(sourceCall).toBeDefined();
    const written = JSON.parse(sourceCall![1] as string);

    expect(written).toHaveProperty('auth.login');
    expect(written).not.toHaveProperty('auth.logout');
  });
});

// ---------------------------------------------------------------------------
// Scenario 7: Changed source value triggers re-translation (sourceHash changed)
// ---------------------------------------------------------------------------
describe('Scenario 7: changed source value triggers re-translation', () => {
  it('calls provider when generatedText hash differs from meta sourceHash, result.updated has the key', async () => {
    const config = makeConfig({ targetLocales: ['es-ES'] });
    const scannedEntries = [makeEntry('auth.login', 'Sign In')];
    const provider = makeProvider({ 'Sign In': 'Iniciar sesión' });

    const existingSourceLocale = JSON.stringify({ 'auth.login': 'Login' });
    const existingTargetLocale = JSON.stringify({ 'auth.login': 'Iniciar sesión' });
    const existingMeta = JSON.stringify({
      version: 1,
      entries: {
        'auth.login': {
          key: 'auth.login',
          sourceHash: '0d00e966', // hashString('Login') — differs from hashString('Sign In')
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: {
            'en-US': 'Login',
            'es-ES': 'Iniciar sesión',
          },
        },
      },
    });

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('en-US.json')) return existingSourceLocale;
      if (p.endsWith('es-ES.json')) return existingTargetLocale;
      if (p.endsWith('.i18n-meta.json')) return existingMeta;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.updated).toContain('auth.login');
    expect(result.skipped).not.toContain('auth.login');

    expect(provider.translate).toHaveBeenCalledTimes(1);
    const call = (provider.translate as MockedFunction<typeof provider.translate>).mock.calls[0][0];
    expect(call.texts).toContain('Sign In');
  });
});

// ---------------------------------------------------------------------------
// Scenario 8: Unchanged source value skips translation (result.skipped)
// ---------------------------------------------------------------------------
describe('Scenario 8: unchanged source value skips translation', () => {
  it('does NOT call provider when generatedText hash matches meta sourceHash, result.skipped has the key', async () => {
    const config = makeConfig({ targetLocales: ['es-ES'] });
    const scannedEntries = [makeEntry('auth.login', 'Login')];
    const provider = makeProvider();

    const existingSourceLocale = JSON.stringify({ 'auth.login': 'Login' });
    const existingTargetLocale = JSON.stringify({ 'auth.login': 'Iniciar sesión' });
    const existingMeta = JSON.stringify({
      version: 1,
      entries: {
        'auth.login': {
          key: 'auth.login',
          sourceHash: '0d00e966', // hashString('Login') — matches
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: {
            'en-US': 'Login',
            'es-ES': 'Iniciar sesión',
          },
        },
      },
    });

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('en-US.json')) return existingSourceLocale;
      if (p.endsWith('es-ES.json')) return existingTargetLocale;
      if (p.endsWith('.i18n-meta.json')) return existingMeta;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.skipped).toContain('auth.login');
    expect(result.updated).not.toContain('auth.login');
    expect(result.added).not.toContain('auth.login');

    expect(provider.translate).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Scenario 9: Sync-based generation (provider with sync() method)
// ---------------------------------------------------------------------------
describe('Scenario 9: sync-based generation via BackendProvider', () => {
  it('calls provider.sync() and writes merged locale files', async () => {
    const config = makeConfig({ targetLocales: ['es-ES', 'fr-FR'] });
    const scannedEntries = [makeEntry('ui.submit', 'Submit')];

    const syncResult: SyncResult = {
      sourceKeys: { 'err.notFound': 'Not found' },
      locales: {
        'es-ES': {
          'err.notFound': 'No encontrado',
          'ui.submit': 'Enviar',
        },
        'fr-FR': {
          'err.notFound': 'Pas trouvé',
          'ui.submit': 'Soumettre',
        },
      },
    };
    const provider = makeSyncProvider(syncResult);

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.added).toContain('ui.submit');
    expect(result.localesWritten).toContain('en-US');
    expect(result.localesWritten).toContain('es-ES');
    expect(result.localesWritten).toContain('fr-FR');

    // provider.sync should be called once with frontendTexts
    expect(provider.sync).toHaveBeenCalledTimes(1);
    const syncCall = (provider.sync as MockedFunction<NonNullable<typeof provider.sync>>).mock.calls[0][0];
    expect(syncCall.targetLocales).toEqual(['es-ES', 'fr-FR']);
    expect(syncCall.frontendTexts).toHaveProperty('ui.submit', 'Submit');

    // provider.translate should NOT be called
    expect(provider.translate).not.toHaveBeenCalled();

    // Verify es-ES.json has both backend key + frontend key
    const calls = mockedWriteFile.mock.calls;
    const esCall = calls.find((c) => String(c[0]).endsWith('es-ES.json'));
    expect(esCall).toBeDefined();
    const esWritten = JSON.parse(esCall![1] as string);
    expect(esWritten['err.notFound']).toBe('No encontrado');
    expect(esWritten['ui.submit']).toBe('Enviar');

    // Verify fr-FR.json
    const frCall = calls.find((c) => String(c[0]).endsWith('fr-FR.json'));
    expect(frCall).toBeDefined();
    const frWritten = JSON.parse(frCall![1] as string);
    expect(frWritten['err.notFound']).toBe('Pas trouvé');
    expect(frWritten['ui.submit']).toBe('Soumettre');
  });

  it('sync branch preserves manual edit on frontend key', async () => {
    const config = makeConfig({ targetLocales: ['es-ES'] });
    const scannedEntries = [makeEntry('ui.submit', 'Submit')];

    const syncResult: SyncResult = {
      sourceKeys: {},
      locales: { 'es-ES': { 'ui.submit': 'Enviar' } },
    };
    const provider = makeSyncProvider(syncResult);

    // User manually edited 'ui.submit' → 'Mandar' in es-ES
    const existingMeta = JSON.stringify({
      version: 1,
      entries: {
        'ui.submit': {
          key: 'ui.submit',
          sourceHash: 'somehash',
          autoGenerated: true,
          lastModified: '2025-01-01T00:00:00.000Z',
          lastAutoValues: { 'en-US': 'Submit', 'es-ES': 'Enviar' },
        },
      },
    });
    const existingEsLocale = JSON.stringify({ 'ui.submit': 'Mandar' });

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('es-ES.json')) return existingEsLocale;
      if (p.endsWith('.i18n-meta.json')) return existingMeta;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    await generate({ config, scannedEntries, provider, cwd: '/fake' });

    const calls = mockedWriteFile.mock.calls;
    const esCall = calls.find((c) => String(c[0]).endsWith('es-ES.json'));
    expect(esCall).toBeDefined();
    const esWritten = JSON.parse(esCall![1] as string);
    // Manual edit 'Mandar' preserved over sync result 'Enviar'
    expect(esWritten['ui.submit']).toBe('Mandar');
  });
});

// ---------------------------------------------------------------------------
// Scenario 10: Backend type skips target locale writing
// ---------------------------------------------------------------------------
describe('Scenario 10: backend type skips target locale writing', () => {
  it('writes only source locale for type=backend, does not call translate', async () => {
    const config = makeConfig({
      type: 'backend',
      targetLocales: [],
    });
    const scannedEntries = [makeEntry('err.notFound', 'Not found')];
    const provider = makeProvider();

    const result = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result.added).toContain('err.notFound');
    expect(result.localesWritten).toContain('en-US');
    expect(result.localesWritten).not.toContain('es-ES');
    expect(provider.translate).not.toHaveBeenCalled();

    const calls = mockedWriteFile.mock.calls;
    const sourceCall = calls.find((c) => String(c[0]).endsWith('en-US.json'));
    expect(sourceCall).toBeDefined();
    const written = JSON.parse(sourceCall![1] as string);
    expect(written['err.notFound']).toBe('Not found');
  });
});

// ---------------------------------------------------------------------------
// Scenario 11: Manual edit survives second run
// ---------------------------------------------------------------------------
describe('Scenario 11: manual edit survives second run', () => {
  it('preserves user-edited "Sign in" on second run when meta records "Login" as lastAutoValue', async () => {
    const config = makeConfig({ targetLocales: [] });
    const scannedEntries = [makeEntry('login', 'Login')];
    const provider = makeProvider();

    // --- First run: no existing files ---
    const result1 = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result1.added).toContain('login');
    expect(result1.localesWritten).toContain('en-US');

    const firstRunCalls = mockedWriteFile.mock.calls;
    const firstSourceCall = firstRunCalls.find((c) => String(c[0]).endsWith('en-US.json'));
    const firstMetaCall = firstRunCalls.find((c) => String(c[0]).endsWith('.i18n-meta.json'));
    expect(firstSourceCall).toBeDefined();
    expect(firstMetaCall).toBeDefined();

    const firstSourceWritten = JSON.parse(firstSourceCall![1] as string);
    expect(firstSourceWritten.login).toBe('Login');

    const firstMetaWritten = JSON.parse(firstMetaCall![1] as string);
    expect(firstMetaWritten.entries['login'].lastAutoValues['en-US']).toBe('Login');

    // --- Second run: user has edited 'Login' → 'Sign in' ---
    vi.clearAllMocks();
    mockedWriteFile.mockResolvedValue(undefined);
    mockedMkdir.mockResolvedValue(undefined);

    const existingSourceAfterEdit = JSON.stringify({ login: 'Sign in' });
    const metaAfterFirstRun = firstMetaCall![1] as string;

    mockedReadFile.mockImplementation(async (path) => {
      const p = String(path);
      if (p.endsWith('en-US.json')) return existingSourceAfterEdit;
      if (p.endsWith('.i18n-meta.json')) return metaAfterFirstRun;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });

    const result2 = await generate({ config, scannedEntries, provider, cwd: '/fake' });

    expect(result2.skipped).toContain('login');

    const secondRunCalls = mockedWriteFile.mock.calls;
    const secondSourceCall = secondRunCalls.find((c) => String(c[0]).endsWith('en-US.json'));
    expect(secondSourceCall).toBeDefined();

    const secondSourceWritten = JSON.parse(secondSourceCall![1] as string);
    expect(secondSourceWritten.login).toBe('Sign in');
  });
});
