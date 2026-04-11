/**
 * E2E smoke tests — exercises the complete install → wizard → generate flow
 * using real temp directories and real filesystem I/O.
 *
 * Mocks used:
 *  - `fetch`   — for BackendProvider HTTP calls in the frontend E2E test
 *  - `prompts` — for wizard tests to avoid interactive TTY prompts
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';

// Mock prompts at the top level — prevents the interactive wizard from
// trying to read from stdin in non-TTY environments.
vi.mock('prompts');

// Import prompts mock so we can configure per-test responses.
import prompts from 'prompts';

// ── Paths ──────────────────────────────────────────────────────────────────────

const FIXTURES_DIR = path.resolve(
  import.meta.dirname ?? path.dirname(new URL(import.meta.url).pathname),
  '../fixtures/e2e',
);

const BACKEND_FIXTURE = path.join(FIXTURES_DIR, 'backend');
const FRONTEND_FIXTURE = path.join(FIXTURES_DIR, 'frontend');

// ── Helper: copy a fixture directory to a fresh temp dir ───────────────────────

async function copyFixtureToTmp(fixturePath: string): Promise<string> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'i18n-boost-e2e-'));
  await copyDir(fixturePath, tmpDir);
  return tmpDir;
}

async function copyDir(src: string, dest: string): Promise<void> {
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await fs.mkdir(destPath, { recursive: true });
      await copyDir(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

/**
 * Patch the .i18nrc.json in a temp dir so that `outputDir` is absolute.
 * The generator uses config.outputDir directly (no cwd join), so we must
 * expand relative paths before running generate.
 */
async function patchOutputDir(tmpDir: string): Promise<string> {
  const rcPath = path.join(tmpDir, '.i18nrc.json');
  const raw = JSON.parse(await fs.readFile(rcPath, 'utf-8')) as Record<string, unknown>;
  const relOutputDir = String(raw['outputDir'] ?? 'src/locales');
  const absOutputDir = path.join(tmpDir, relOutputDir);
  raw['outputDir'] = absOutputDir;
  await fs.writeFile(rcPath, JSON.stringify(raw, null, 2), 'utf-8');
  return absOutputDir;
}

// ── Programmatic API under test ────────────────────────────────────────────────

import { runGenerate } from '../../src/commands/generate.js';
import { runPostinstall } from '../../src/setup/postinstall.js';

// ── Suite ──────────────────────────────────────────────────────────────────────

describe('E2E smoke tests', () => {
  let tmpDir: string;
  let originalIsTTY: boolean | undefined;

  beforeEach(async () => {
    // Ensure TTY is true so postinstall doesn't short-circuit
    originalIsTTY = process.stdout.isTTY;
    Object.defineProperty(process.stdout, 'isTTY', {
      value: true,
      writable: true,
      configurable: true,
    });
    // Silence console output during tests
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    // Restore TTY
    Object.defineProperty(process.stdout, 'isTTY', {
      value: originalIsTTY,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    // Clean up temp directory
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  // ── Backend generate ──────────────────────────────────────────────────────────

  describe('backend fixture: runGenerate', () => {
    it('writes en-US.json with keys from tt() calls', async () => {
      tmpDir = await copyFixtureToTmp(BACKEND_FIXTURE);
      const localesDir = await patchOutputDir(tmpDir);

      await runGenerate({ cwd: tmpDir });

      const enUsPath = path.join(localesDir, 'en-US.json');
      const content = JSON.parse(await fs.readFile(enUsPath, 'utf-8')) as Record<
        string,
        unknown
      >;

      // Flat format: { 'server.welcome': '...', 'server.notFound': '...' }
      expect(content['server.welcome']).toBe('Welcome to the API');
      expect(content['server.notFound']).toBe('Resource not found');
    });

    it('writes .i18n-meta.json with lastAutoValues populated', async () => {
      tmpDir = await copyFixtureToTmp(BACKEND_FIXTURE);
      const localesDir = await patchOutputDir(tmpDir);

      await runGenerate({ cwd: tmpDir });

      const metaPath = path.join(localesDir, '.i18n-meta.json');
      const meta = JSON.parse(await fs.readFile(metaPath, 'utf-8')) as {
        version: number;
        entries: Record<string, { lastAutoValues: Record<string, string> }>;
      };

      expect(meta.version).toBe(1);
      expect(meta.entries['server.welcome']).toBeDefined();
      expect(meta.entries['server.welcome'].lastAutoValues['en-US']).toBe(
        'Welcome to the API',
      );
      expect(meta.entries['server.notFound']).toBeDefined();
      expect(meta.entries['server.notFound'].lastAutoValues['en-US']).toBe(
        'Resource not found',
      );
    });

    it('does NOT write es-ES.json (backend type skips target locales)', async () => {
      tmpDir = await copyFixtureToTmp(BACKEND_FIXTURE);
      const localesDir = await patchOutputDir(tmpDir);

      await runGenerate({ cwd: tmpDir });

      const esEsPath = path.join(localesDir, 'es-ES.json');
      expect(existsSync(esEsPath)).toBe(false);
    });
  });

  // ── Frontend generate ─────────────────────────────────────────────────────────

  describe('frontend fixture: runGenerate with translate', () => {
    it('writes es-ES.json when fetch mock returns translations', async () => {
      tmpDir = await copyFixtureToTmp(FRONTEND_FIXTURE);
      const localesDir = await patchOutputDir(tmpDir);

      // Mock fetch — BackendProvider.sync() will POST to the /sync URL
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          sourceKeys: {},
          locales: { 'es-ES': { 'app.greeting': 'Hola Mundo' } },
        }),
        text: async () => '',
      } as unknown as Response);
      vi.stubGlobal('fetch', mockFetch);

      await runGenerate({ cwd: tmpDir, translate: true });

      // BackendProvider.sync() derives URL: .../translate → .../sync
      expect(mockFetch).toHaveBeenCalledWith(
        'http://localhost:0/sync',
        expect.objectContaining({
          headers: expect.objectContaining({ 'x-i18n-secret': 'test-secret' }),
        }),
      );

      const esEsPath = path.join(localesDir, 'es-ES.json');
      const content = JSON.parse(await fs.readFile(esEsPath, 'utf-8')) as Record<
        string,
        unknown
      >;

      // Flat format: { 'app.greeting': 'Hola Mundo' }
      expect(content['app.greeting']).toBe('Hola Mundo');
    });

    it('also writes en-US.json for frontend fixture', async () => {
      tmpDir = await copyFixtureToTmp(FRONTEND_FIXTURE);
      const localesDir = await patchOutputDir(tmpDir);

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          sourceKeys: {},
          locales: { 'es-ES': { 'app.greeting': 'Hola Mundo' } },
        }),
        text: async () => '',
      } as unknown as Response);
      vi.stubGlobal('fetch', mockFetch);

      await runGenerate({ cwd: tmpDir, translate: true });

      const enUsPath = path.join(localesDir, 'en-US.json');
      const content = JSON.parse(await fs.readFile(enUsPath, 'utf-8')) as Record<
        string,
        unknown
      >;
      // Flat format
      expect(content['app.greeting']).toBe('Hello World');
    });
  });

  // ── Postinstall wizard ────────────────────────────────────────────────────────

  describe('postinstall wizard', () => {
    it('writes .i18nrc.json when prompts are answered (backend flow)', async () => {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'i18n-boost-e2e-'));

      // Script the wizard prompts in order for the backend flow:
      // Q1: projectType → backend
      // Q2: outputDir → src/locales
      // Q3: provider → none
      // Q5: addScript → false (no package.json exists, so prompt fires)
      // Q6: confirm → true
      vi.mocked(prompts).mockImplementation(
        async (questions: Parameters<typeof prompts>[0]) => {
          const q = Array.isArray(questions) ? questions[0] : questions;
          const name = (q as { name: string }).name;
          const responses: Record<string, unknown> = {
            projectType: 'backend',
            outputDir: 'src/locales',
            provider: 'none',
            addScript: false,
            confirm: true,
          };
          if (name in responses) {
            return { [name]: responses[name] } as Awaited<ReturnType<typeof prompts>>;
          }
          return {} as Awaited<ReturnType<typeof prompts>>;
        },
      );

      await runPostinstall({ cwd: tmpDir });

      const rcPath = path.join(tmpDir, '.i18nrc.json');
      expect(existsSync(rcPath)).toBe(true);

      const config = JSON.parse(await fs.readFile(rcPath, 'utf-8')) as Record<
        string,
        unknown
      >;
      expect(config['type']).toBe('backend');
    });

    it('skips runInit when .i18nrc.json already exists', async () => {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'i18n-boost-e2e-'));

      // Pre-write a config so postinstall should skip
      const existingConfig = { type: 'backend', provider: { name: 'none' } };
      await fs.writeFile(
        path.join(tmpDir, '.i18nrc.json'),
        JSON.stringify(existingConfig),
        'utf-8',
      );

      // prompts should never be called
      const promptsSpy = vi.mocked(prompts);
      promptsSpy.mockClear();

      await runPostinstall({ cwd: tmpDir });

      // The file should be unchanged (same content)
      const content = JSON.parse(
        await fs.readFile(path.join(tmpDir, '.i18nrc.json'), 'utf-8'),
      ) as Record<string, unknown>;
      expect(content['type']).toBe('backend');

      // prompts was never invoked because config already existed
      expect(promptsSpy).not.toHaveBeenCalled();
    });
  });
});
