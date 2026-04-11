import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { I18nBoostConfig } from '../../src/config/types.js';
import type { ScannedEntry } from '../../src/core/scanner.js';

// Mock modules before importing the command
vi.mock('../../src/config/loader.js', () => ({
  loadConfig: vi.fn(),
}));

vi.mock('../../src/core/scanner.js', () => ({
  scanSourceFiles: vi.fn(),
}));

import { loadConfig } from '../../src/config/loader.js';
import { scanSourceFiles } from '../../src/core/scanner.js';
import { runScan } from '../../src/commands/scan.js';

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
  {
    key: 'greeting.bye',
    defaultText: undefined,
    generatedText: 'Bye',
    filePath: '/project/src/app.ts',
    line: 8,
    column: 10,
  },
];

describe('runScan', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let processExitSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    processExitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as (code?: number) => never);
    vi.mocked(loadConfig).mockResolvedValue(mockConfig);
    vi.mocked(scanSourceFiles).mockResolvedValue(mockEntries);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('calls loadConfig and scanSourceFiles with correct args', async () => {
    const cwd = '/project';
    await runScan({ cwd });

    expect(loadConfig).toHaveBeenCalledWith(cwd);
    expect(scanSourceFiles).toHaveBeenCalledWith({
      include: mockConfig.include,
      exclude: mockConfig.exclude,
      cwd,
    });
  });

  it('uses process.cwd() when no cwd is provided', async () => {
    await runScan({});

    expect(loadConfig).toHaveBeenCalledWith(process.cwd());
  });

  it('prints "Found N translation keys" summary', async () => {
    await runScan({ cwd: '/project' });

    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('Found 2 translation keys'))).toBe(true);
  });

  it('prints each key in output', async () => {
    await runScan({ cwd: '/project' });

    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('greeting.hello'))).toBe(true);
    expect(logCalls.some((msg) => msg.includes('greeting.bye'))).toBe(true);
  });

  it('works with empty results (0 keys)', async () => {
    vi.mocked(scanSourceFiles).mockResolvedValue([]);

    await runScan({ cwd: '/project' });

    const logCalls = consoleSpy.mock.calls.map((args) => args[0] as string);
    expect(logCalls.some((msg) => msg.includes('Found 0 translation keys'))).toBe(true);
  });

  it('prints error and exits non-zero when loadConfig throws', async () => {
    vi.mocked(loadConfig).mockRejectedValue(new Error('Config not found'));

    await runScan({ cwd: '/project' });

    expect(consoleErrorSpy).toHaveBeenCalledWith(expect.stringContaining('Config not found'));
    expect(processExitSpy).toHaveBeenCalledWith(1);
  });
});
