import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { loadConfig, validateConfig, resolveConfigPath } from '../../src/config/loader.js';
import { DEFAULT_CONFIG } from '../../src/config/types.js';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-boost-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

// ── Test 1: No config file → returns DEFAULT_CONFIG ──────────────────────────
describe('loadConfig', () => {
  it('returns DEFAULT_CONFIG when no config file exists', async () => {
    const config = await loadConfig(tmpDir);
    expect(config).toEqual(DEFAULT_CONFIG);
  });

  // ── Test 2: .i18nrc.json with valid partial config → deep-merged with defaults
  it('merges partial .i18nrc.json with defaults', async () => {
    const partial = {
      sourceLocale: 'en-US',
      targetLocales: ['es-ES', 'de-DE'],
      outputDir: 'public/locales',
    };
    fs.writeFileSync(path.join(tmpDir, '.i18nrc.json'), JSON.stringify(partial));

    const config = await loadConfig(tmpDir);

    expect(config.sourceLocale).toBe('en-US');
    expect(config.targetLocales).toEqual(['es-ES', 'de-DE']);
    expect(config.outputDir).toBe('public/locales');
    // defaults should fill in missing fields
    expect(config.preset).toBe('i18next');
    expect(config.include).toEqual(DEFAULT_CONFIG.include);
    expect(config.exclude).toEqual(DEFAULT_CONFIG.exclude);
    expect(config.provider).toEqual(DEFAULT_CONFIG.provider);
    expect(config.transform).toEqual(DEFAULT_CONFIG.transform);
  });

  // ── Test 3: .i18nrc.json with all fields → all fields applied correctly ─────
  it('applies all fields from a complete .i18nrc.json', async () => {
    const full = {
      type: 'backend',
      sourceLocale: 'fr-FR',
      targetLocales: [],
      include: ['app/**/*.ts'],
      exclude: ['**/*.spec.*'],
      outputDir: 'i18n/locales',
      preset: 'next-intl',
      provider: { name: 'anthropic', model: 'claude-sonnet-4-6' },
      transform: { enabled: true, importSource: 'next-intl', functionName: 't' },
    };
    fs.writeFileSync(path.join(tmpDir, '.i18nrc.json'), JSON.stringify(full));

    const config = await loadConfig(tmpDir);

    expect(config.type).toBe('backend');
    expect(config.sourceLocale).toBe('fr-FR');
    expect(config.targetLocales).toEqual([]);
    expect(config.include).toEqual(['app/**/*.ts']);
    expect(config.exclude).toEqual(['**/*.spec.*']);
    expect(config.outputDir).toBe('i18n/locales');
    expect(config.preset).toBe('next-intl');
    expect(config.provider.name).toBe('anthropic');
    expect((config.provider as { model?: string }).model).toBe('claude-sonnet-4-6');
    expect(config.transform.enabled).toBe(true);
    expect(config.transform.importSource).toBe('next-intl');
  });

  // ── Test 4: .i18nrc.js (CJS programmatic config) → loaded and merged ────────
  it('loads and merges a .i18nrc.js CJS config', async () => {
    const cjsContent = `module.exports = {
  sourceLocale: 'en-US',
  targetLocales: ['ja-JP'],
  outputDir: 'src/i18n',
  provider: { name: 'deepl' }
};`;
    fs.writeFileSync(path.join(tmpDir, '.i18nrc.js'), cjsContent);

    const config = await loadConfig(tmpDir);

    expect(config.sourceLocale).toBe('en-US');
    expect(config.targetLocales).toEqual(['ja-JP']);
    expect(config.outputDir).toBe('src/i18n');
    expect(config.provider.name).toBe('deepl');
  });

  // ── Test 5: package.json with "i18n-boost" key → loaded and merged ────────
  it('loads config from package.json "i18n-boost" key', async () => {
    const pkgJson = {
      name: 'my-app',
      version: '1.0.0',
      'i18n-boost': {
        sourceLocale: 'en-US',
        targetLocales: ['pt-BR'],
        preset: 'next-intl',
        provider: { name: 'none' },
      },
    };
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify(pkgJson));

    const config = await loadConfig(tmpDir);

    expect(config.sourceLocale).toBe('en-US');
    expect(config.targetLocales).toEqual(['pt-BR']);
    expect(config.preset).toBe('next-intl');
    expect(config.provider.name).toBe('none');
  });

  // ── Test 6: .i18nrc.json wins over .i18nrc.js when both exist ────────────────
  it('prefers .i18nrc.json over .i18nrc.js when both exist', async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.i18nrc.json'),
      JSON.stringify({ sourceLocale: 'en-US', outputDir: 'from-json' }),
    );
    fs.writeFileSync(
      path.join(tmpDir, '.i18nrc.js'),
      `module.exports = { sourceLocale: 'en-US', outputDir: 'from-js' };`,
    );

    const config = await loadConfig(tmpDir);
    expect(config.outputDir).toBe('from-json');
  });

  // ── Test 7: Invalid sourceLocale 'en_US' → throws with descriptive message ───
  it('throws for invalid sourceLocale using underscore', async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.i18nrc.json'),
      JSON.stringify({ sourceLocale: 'en_US' }),
    );

    await expect(loadConfig(tmpDir)).rejects.toThrow(/en_US/);
    await expect(loadConfig(tmpDir)).rejects.toThrow(/BCP-47/i);
  });

  // ── Test 8: sourceLocale appears in targetLocales → throws ───────────────────
  it('throws when sourceLocale appears in targetLocales', async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.i18nrc.json'),
      JSON.stringify({ sourceLocale: 'en-US', targetLocales: ['es-ES', 'en-US'] }),
    );

    await expect(loadConfig(tmpDir)).rejects.toThrow(/sourceLocale.*targetLocales|cannot be in/i);
  });

  // ── Test 9: type: 'backend' with targetLocales → warns ───────────────────────
  it('warns when type is backend and targetLocales is non-empty', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fs.writeFileSync(
      path.join(tmpDir, '.i18nrc.json'),
      JSON.stringify({
        type: 'backend',
        sourceLocale: 'en-US',
        targetLocales: ['es-ES'],
      }),
    );

    await loadConfig(tmpDir);
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy.mock.calls[0][0]).toMatch(/targetLocales.*ignored|Backend projects/i);
  });

  // ── Test 10: provider.name 'backend' without url → throws ────────────────────
  it("throws when provider.name is 'backend' and url is missing", async () => {
    fs.writeFileSync(
      path.join(tmpDir, '.i18nrc.json'),
      JSON.stringify({
        sourceLocale: 'en-US',
        provider: { name: 'backend' },
      }),
    );

    await expect(loadConfig(tmpDir)).rejects.toThrow(/provider\.url.*required|required.*provider\.url/i);
  });

});

// ── resolveConfigPath tests ───────────────────────────────────────────────────
describe('resolveConfigPath', () => {
  it('returns null when no config file exists', () => {
    expect(resolveConfigPath(tmpDir)).toBeNull();
  });

  it('returns .i18nrc.json path when it exists', () => {
    fs.writeFileSync(path.join(tmpDir, '.i18nrc.json'), '{}');
    expect(resolveConfigPath(tmpDir)).toBe(path.join(tmpDir, '.i18nrc.json'));
  });

  it('returns .i18nrc.js path when only js exists', () => {
    fs.writeFileSync(path.join(tmpDir, '.i18nrc.js'), 'module.exports = {}');
    expect(resolveConfigPath(tmpDir)).toBe(path.join(tmpDir, '.i18nrc.js'));
  });

  it('returns .i18nrc.cjs path when only cjs exists', () => {
    fs.writeFileSync(path.join(tmpDir, '.i18nrc.cjs'), 'module.exports = {}');
    expect(resolveConfigPath(tmpDir)).toBe(path.join(tmpDir, '.i18nrc.cjs'));
  });

  it('returns package.json path when it has i18n-boost key', () => {
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ 'i18n-boost': { sourceLocale: 'en-US' } }),
    );
    expect(resolveConfigPath(tmpDir)).toBe(path.join(tmpDir, 'package.json'));
  });

  it('returns null for package.json without i18n-boost key', () => {
    fs.writeFileSync(path.join(tmpDir, 'package.json'), JSON.stringify({ name: 'app' }));
    expect(resolveConfigPath(tmpDir)).toBeNull();
  });
});

// ── validateConfig tests ──────────────────────────────────────────────────────
describe('validateConfig', () => {
  it('throws for unknown preset', () => {
    expect(() =>
      validateConfig({ sourceLocale: 'en-US', preset: 'vue-i18n' }),
    ).toThrow(/preset/i);
  });

  it('throws for unknown provider.name', () => {
    expect(() =>
      validateConfig({ sourceLocale: 'en-US', provider: { name: 'google' } }),
    ).toThrow(/provider\.name/i);
  });

  it('throws for non-boolean transform.enabled', () => {
    expect(() =>
      validateConfig({ sourceLocale: 'en-US', transform: { enabled: 'yes', importSource: 'i18next', functionName: 't' } }),
    ).toThrow(/transform\.enabled/i);
  });

  it('throws for empty include array', () => {
    expect(() =>
      validateConfig({ sourceLocale: 'en-US', include: [] }),
    ).toThrow(/include/i);
  });

  it('throws for invalid targetLocale code', () => {
    expect(() =>
      validateConfig({ sourceLocale: 'en-US', targetLocales: ['xx-XX'] }),
    ).toThrow(/xx-XX/);
  });
});
