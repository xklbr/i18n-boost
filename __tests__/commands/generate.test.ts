import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { I18nBoostConfig } from '../../src/config/types.js';
import type { ScannedEntry } from '../../src/core/scanner.js';
import type { GenerateResult } from '../../src/core/generator.js';
import type { TranslationProvider } from '../../src/providers/types.js';

// Mock modules before importing the command
vi.mock('../../src/config/loader.js', () => ({
  loadConfig: vi.fn(),
}));

vi.mock('../../src/core/scanner.js', () => ({
  scanSourceFiles: vi.fn(),
}));

vi.mock('../../src/core/generator.js', () => ({
  generate: vi.fn(),
}));

vi.mock('../../src/providers/index.js', () => ({
  createProvider: vi.fn(),
}));

vi.mock('../../src/core/transformers/runner.js', () => ({
  runTransform: vi.fn(),
}));

import { loadConfig } from '../../src/config/loader.js';
import { scanSourceFiles } from '../../src/core/scanner.js';
import { generate } from '../../src/core/generator.js';
import { createProvider } from '../../src/providers/index.js';
import { runTransform } from '../../src/core/transformers/runner.js';
import { runGenerate } from '../../src/commands/generate.js';

const mockConfig: I18nBoostConfig = {
  type: 'frontend',
  sourceLocale: 'en-US',
  targetLocales: ['es-ES'],
  include: ['src/**/*.ts'],
  exclude: ['**/*.test.ts'],
  outputDir: 'locales',
  outputFormat: 'nested',
  preset: 'i18next',
  provider: { name: 'none' },
  transform: { enabled: false, importSource: 'i18n-boost/tt', functionName: 'tt' },
};

const mockEntries: ScannedEntry[] = [
  {
    key: 'greeting.hello',
    defaultText: 'Hello',
    generatedText: 'Hello',
    filePath: '/project/src/app.ts',
    line: 5,
    column: 10,
  },
];

const mockProvider: TranslationProvider = {
  translate: vi.fn(),
};

const mockResult: GenerateResult = {
  added: ['greeting.hello'],
  updated: [],
  removed: [],
  skipped: [],
  localesWritten: ['en-US', 'es-ES'],
  dryRun: false,
};

describe('runGenerate', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let processExitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    processExitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as (code?: number) => never);
    vi.mocked(loadConfig).mockResolvedValue(mockConfig);
    vi.mocked(scanSourceFiles).mockResolvedValue(mockEntries);
    vi.mocked(createProvider).mockResolvedValue(mockProvider);
    vi.mocked(generate).mockResolvedValue(mockResult);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('calls loadConfig, scanSourceFiles, createProvider, and generate with correct args', async () => {
    const cwd = '/project';
    await runGenerate({ cwd });

    expect(loadConfig).toHaveBeenCalledWith(cwd);
    expect(scanSourceFiles).toHaveBeenCalledWith({
      include: mockConfig.include,
      exclude: mockConfig.exclude,
      cwd,
    });
    expect(createProvider).toHaveBeenCalledWith(mockConfig.provider);
    expect(generate).toHaveBeenCalledWith({
      config: mockConfig,
      scannedEntries: mockEntries,
      provider: mockProvider,
      dryRun: false,
      cwd,
    });
  });

  it('prints "Added: N keys" summary', async () => {
    await runGenerate({ cwd: '/project' });

    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('Added: 1 keys'))).toBe(true);
    expect(logCalls.some((msg) => msg.includes('Updated: 0 keys'))).toBe(true);
    expect(logCalls.some((msg) => msg.includes('Removed: 0 keys'))).toBe(true);
    expect(logCalls.some((msg) => msg.includes('Skipped: 0 keys (unchanged)'))).toBe(true);
  });

  it('prints locale names when files are written', async () => {
    await runGenerate({ cwd: '/project' });

    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('en-US'))).toBe(true);
    expect(logCalls.some((msg) => msg.includes('es-ES'))).toBe(true);
  });

  it('dry-run mode prints "Dry run — no files written"', async () => {
    vi.mocked(generate).mockResolvedValue({
      ...mockResult,
      localesWritten: [],
      dryRun: true,
    });

    await runGenerate({ dryRun: true, cwd: '/project' });

    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: true }),
    );
    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('Dry run — no files written'))).toBe(true);
  });

  it('error propagation: if loadConfig throws, prints error and exits non-zero', async () => {
    vi.mocked(loadConfig).mockRejectedValue(new Error('No config found'));

    await runGenerate({ cwd: '/project' });

    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('No config found'));
    expect(processExitSpy).toHaveBeenCalledWith(1);
  });

  it('uses process.cwd() when no cwd is provided', async () => {
    await runGenerate({});

    expect(loadConfig).toHaveBeenCalledWith(process.cwd());
  });

  it('handles error from generate call', async () => {
    vi.mocked(generate).mockRejectedValue(new Error('Translation failed'));

    await runGenerate({ cwd: '/project' });

    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Translation failed'));
    expect(processExitSpy).toHaveBeenCalledWith(1);
  });

  it('respects --no-translate by using NoneProvider', async () => {
    const configWithAnthropicProvider: I18nBoostConfig = {
      ...mockConfig,
      provider: { name: 'anthropic' },
    };
    vi.mocked(loadConfig).mockResolvedValue(configWithAnthropicProvider);

    await runGenerate({ translate: false, cwd: '/fake' });

    expect(createProvider).toHaveBeenCalledWith({ name: 'none' });
  });

  it('calls runTransform when --transform flag is set', async () => {
    vi.mocked(runTransform).mockResolvedValue({ filesChanged: 2, totalReplacements: 3 });

    await runGenerate({ transform: true, cwd: '/project' });

    expect(runTransform).toHaveBeenCalledWith({
      config: mockConfig,
      filePaths: mockEntries.map((e) => e.filePath),
      cwd: '/project',
    });
  });

  it('calls runTransform when config.transform.enabled is true', async () => {
    const configWithTransform: I18nBoostConfig = {
      ...mockConfig,
      transform: { enabled: true, importSource: 'i18next', functionName: 't' },
    };
    vi.mocked(loadConfig).mockResolvedValue(configWithTransform);
    vi.mocked(runTransform).mockResolvedValue({ filesChanged: 1, totalReplacements: 2 });

    await runGenerate({ cwd: '/project' });

    expect(runTransform).toHaveBeenCalledWith({
      config: configWithTransform,
      filePaths: mockEntries.map((e) => e.filePath),
      cwd: '/project',
    });
  });

  it('skips runTransform when neither flag nor config.transform.enabled', async () => {
    await runGenerate({ cwd: '/project' });

    expect(runTransform).not.toHaveBeenCalled();
  });

  it('prints transform summary when transform runs', async () => {
    vi.mocked(runTransform).mockResolvedValue({ filesChanged: 2, totalReplacements: 5 });

    await runGenerate({ transform: true, cwd: '/project' });

    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('2 files') && msg.includes('5 replacements'))).toBe(true);
  });
});
