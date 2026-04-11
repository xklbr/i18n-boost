import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock prompts before any imports
vi.mock('prompts');

// Mock node:fs/promises
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn(),
  writeFile: vi.fn(),
  mkdir: vi.fn(),
}));

import prompts from 'prompts';
import { readFile, writeFile } from 'node:fs/promises';
import { runInit } from '../../src/commands/init.js';

const mockReadFile = vi.mocked(readFile);
const mockWriteFile = vi.mocked(writeFile);
const mockPrompts = vi.mocked(prompts);

const BASE_PACKAGE_JSON = JSON.stringify(
  { name: 'test-project', version: '1.0.0', scripts: {} },
  null,
  2,
);

describe('runInit', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockWriteFile.mockResolvedValue(undefined);
    // Default: package.json exists, no i18nrc
    mockReadFile.mockImplementation(async (filePath: unknown) => {
      const p = String(filePath);
      if (p.endsWith('package.json')) return BASE_PACKAGE_JSON as unknown as Buffer;
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // ─────────────────────────────────────────────────────────────────────
  // Back-End flow — provider = none
  // ─────────────────────────────────────────────────────────────────────
  describe('Back-End flow — provider none', () => {
    beforeEach(() => {
      // Sequence of prompts answers (one call per question)
      mockPrompts
        // Q1: project type → backend
        .mockResolvedValueOnce({ projectType: 'backend' })
        // Q2: output dir
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        // Q3: provider
        .mockResolvedValueOnce({ provider: 'none' })
        // Q4: add script?
        .mockResolvedValueOnce({ addScript: true })
        // Q5: confirm
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with type backend', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.type).toBe('backend');
      expect(written.outputDir).toBe('src/locales');
      expect(written.provider?.name).toBe('none');
    });

    it('adds i18gen script to package.json when user says yes', async () => {
      await runInit({ cwd: '/project' });

      const pkgCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('package.json'),
      );
      expect(pkgCall).toBeDefined();
      const updated = JSON.parse(String(pkgCall![1]));
      expect(updated.scripts['i18gen']).toBe('i18n-boost generate');
    });

    it('prints router snippet after backend flow', async () => {
      await runInit({ cwd: '/project' });

      const allOutput = consoleSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(allOutput).toMatch(/createI18nRouter/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Back-End flow — provider = anthropic (model prompt)
  // ─────────────────────────────────────────────────────────────────────
  describe('Back-End flow — provider anthropic', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'backend' })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ provider: 'anthropic' })
        // model
        .mockResolvedValueOnce({ model: 'claude-haiku-4-5-20251001' })
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with provider anthropic and model', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.provider?.name).toBe('anthropic');
      expect(written.provider?.model).toBe('claude-haiku-4-5-20251001');
    });

    it('does NOT modify package.json when user says no', async () => {
      await runInit({ cwd: '/project' });

      const pkgCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('package.json'),
      );
      expect(pkgCall).toBeUndefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Back-End flow — provider = libre-translate (URL prompt)
  // ─────────────────────────────────────────────────────────────────────
  describe('Back-End flow — provider libre-translate', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'backend' })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ provider: 'libre-translate' })
        // apiUrl
        .mockResolvedValueOnce({ apiUrl: 'http://localhost:5000' })
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with provider libre-translate and apiUrl', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.provider?.name).toBe('libre-translate');
      expect(written.provider?.apiUrl).toBe('http://localhost:5000');
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Front-End flow — no secret
  // ─────────────────────────────────────────────────────────────────────
  describe('Front-End flow — no secret', () => {
    beforeEach(() => {
      mockPrompts
        // Q1: project type → frontend
        .mockResolvedValueOnce({ projectType: 'frontend' })
        // Q2: preset
        .mockResolvedValueOnce({ preset: 'i18next' })
        // Q3: source locale
        .mockResolvedValueOnce({ sourceLocale: 'en-US' })
        // Q4: target locales
        .mockResolvedValueOnce({ targetLocales: ['es-ES', 'fr-FR'] })
        // Q5: output dir
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        // Q6: strategy → via backend
        .mockResolvedValueOnce({ strategy: 'backend' })
        // Q7: backend URL
        .mockResolvedValueOnce({ backendUrl: 'http://localhost:3001/api/i18n/sync' })
        // Q8: secret (blank)
        .mockResolvedValueOnce({ secret: '' })
        // Q9: add script
        .mockResolvedValueOnce({ addScript: true })
        // Q10: confirm
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with type frontend', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.type).toBe('frontend');
      expect(written.preset).toBe('i18next');
      expect(written.sourceLocale).toBe('en-US');
      expect(written.targetLocales).toEqual(['es-ES', 'fr-FR']);
      expect(written.outputDir).toBe('src/locales');
      expect(written.provider?.name).toBe('backend');
      expect(written.provider?.url).toBe('http://localhost:3001/api/i18n/sync');
      expect(written.provider?.secret).toBeUndefined();
    });

    it('adds i18gen script to package.json', async () => {
      await runInit({ cwd: '/project' });

      const pkgCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('package.json'),
      );
      expect(pkgCall).toBeDefined();
      const updated = JSON.parse(String(pkgCall![1]));
      expect(updated.scripts['i18gen']).toBe('i18n-boost generate');
    });

    it('prints tt() usage snippet', async () => {
      await runInit({ cwd: '/project' });

      const allOutput = consoleSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(allOutput).toMatch(/tt\(/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Front-End flow — with secret
  // ─────────────────────────────────────────────────────────────────────
  describe('Front-End flow — with secret', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'frontend' })
        .mockResolvedValueOnce({ preset: 'next-intl' })
        .mockResolvedValueOnce({ sourceLocale: 'en-US' })
        .mockResolvedValueOnce({ targetLocales: ['de-DE'] })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ strategy: 'backend' })
        .mockResolvedValueOnce({ backendUrl: 'http://localhost:3001/api/i18n/sync' })
        .mockResolvedValueOnce({ secret: 'mysecret' })
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with secret in provider config', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.type).toBe('frontend');
      expect(written.preset).toBe('next-intl');
      expect(written.provider?.secret).toBe('mysecret');
    });

    it('does NOT write package.json when user says no', async () => {
      await runInit({ cwd: '/project' });

      const pkgCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('package.json'),
      );
      expect(pkgCall).toBeUndefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // package.json already has i18gen script — should not duplicate
  // ─────────────────────────────────────────────────────────────────────
  describe('package.json already has i18gen', () => {
    beforeEach(() => {
      const pkgWithScript = JSON.stringify(
        {
          name: 'test-project',
          scripts: { i18gen: 'i18n-boost generate' },
        },
        null,
        2,
      );
      mockReadFile.mockImplementation(async (filePath: unknown) => {
        const p = String(filePath);
        if (p.endsWith('package.json')) return pkgWithScript as unknown as Buffer;
        throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      });

      mockPrompts
        .mockResolvedValueOnce({ projectType: 'backend' })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ provider: 'none' })
        // addScript question should not be asked (already exists)
        .mockResolvedValueOnce({ confirm: true });
    });

    it('does not ask about adding script and does not write package.json', async () => {
      await runInit({ cwd: '/project' });

      const pkgCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('package.json'),
      );
      expect(pkgCall).toBeUndefined();
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Front-End flow — direct provider (anthropic)
  // ─────────────────────────────────────────────────────────────────────
  describe('Front-End flow — direct provider (anthropic)', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'frontend' })
        .mockResolvedValueOnce({ preset: 'i18next' })
        .mockResolvedValueOnce({ sourceLocale: 'en-US' })
        .mockResolvedValueOnce({ targetLocales: ['es-ES'] })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        // strategy → direct
        .mockResolvedValueOnce({ strategy: 'direct' })
        // provider → anthropic
        .mockResolvedValueOnce({ provider: 'anthropic' })
        // model
        .mockResolvedValueOnce({ model: 'claude-haiku-4-5-20251001' })
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with direct anthropic provider (no url field)', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.type).toBe('frontend');
      expect(written.provider?.name).toBe('anthropic');
      expect(written.provider?.model).toBe('claude-haiku-4-5-20251001');
      expect(written.provider?.url).toBeUndefined();
    });

    it('prints env var hint for anthropic', async () => {
      await runInit({ cwd: '/project' });

      const allOutput = consoleSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(allOutput).toMatch(/Anthropic/);
      expect(allOutput).toMatch(/I18NBOOST_KEY/);
    });

    it('prints tt() snippet', async () => {
      await runInit({ cwd: '/project' });

      const allOutput = consoleSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(allOutput).toMatch(/tt\(/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Front-End flow — direct provider (deepl)
  // ─────────────────────────────────────────────────────────────────────
  describe('Front-End flow — direct provider (deepl)', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'frontend' })
        .mockResolvedValueOnce({ preset: 'next-intl' })
        .mockResolvedValueOnce({ sourceLocale: 'en-US' })
        .mockResolvedValueOnce({ targetLocales: ['de-DE'] })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ strategy: 'direct' })
        .mockResolvedValueOnce({ provider: 'deepl' })
        // no model question for deepl
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with deepl provider, no url', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.provider?.name).toBe('deepl');
      expect(written.provider?.url).toBeUndefined();
    });

    it('prints env var hint for deepl', async () => {
      await runInit({ cwd: '/project' });

      const allOutput = consoleSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(allOutput).toMatch(/DeepL/);
      expect(allOutput).toMatch(/I18NBOOST_KEY/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Front-End flow — direct provider (none)
  // ─────────────────────────────────────────────────────────────────────
  describe('Front-End flow — direct provider (none)', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'frontend' })
        .mockResolvedValueOnce({ preset: 'i18next' })
        .mockResolvedValueOnce({ sourceLocale: 'en-US' })
        .mockResolvedValueOnce({ targetLocales: ['es-ES'] })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ strategy: 'direct' })
        .mockResolvedValueOnce({ provider: 'none' })
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: true });
    });

    it('writes .i18nrc.json with provider none', async () => {
      await runInit({ cwd: '/project' });

      const rcCall = mockWriteFile.mock.calls.find(([p]) =>
        String(p).endsWith('.i18nrc.json'),
      );
      expect(rcCall).toBeDefined();
      const written = JSON.parse(String(rcCall![1]));
      expect(written.provider?.name).toBe('none');
    });

    it('does NOT print env var hint for none', async () => {
      await runInit({ cwd: '/project' });

      const allOutput = consoleSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(allOutput).not.toMatch(/I18NBOOST_KEY/);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Abort on confirm=false
  // ─────────────────────────────────────────────────────────────────────
  describe('User cancels at confirm', () => {
    beforeEach(() => {
      mockPrompts
        .mockResolvedValueOnce({ projectType: 'backend' })
        .mockResolvedValueOnce({ outputDir: 'src/locales' })
        .mockResolvedValueOnce({ provider: 'none' })
        .mockResolvedValueOnce({ addScript: false })
        .mockResolvedValueOnce({ confirm: false });
    });

    it('does not write any files', async () => {
      await runInit({ cwd: '/project' });

      expect(mockWriteFile).not.toHaveBeenCalled();
    });
  });
});
