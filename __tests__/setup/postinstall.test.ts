import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock node:fs before importing the module under test
vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
}));

// Mock the init command
vi.mock('../../src/commands/init.js', () => ({
  runInit: vi.fn(),
}));

import { existsSync } from 'node:fs';
import { runInit } from '../../src/commands/init.js';
import { runPostinstall } from '../../src/setup/postinstall.js';

const mockExistsSync = vi.mocked(existsSync);
const mockRunInit = vi.mocked(runInit);

describe('runPostinstall', () => {
  let originalIsTTY: boolean | undefined;
  let originalInitCwd: string | undefined;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    originalIsTTY = process.stdout.isTTY;
    originalInitCwd = process.env.INIT_CWD;
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    // Default: no config files, TTY is true
    mockExistsSync.mockReturnValue(false);
    Object.defineProperty(process.stdout, 'isTTY', { value: true, writable: true, configurable: true });
    mockRunInit.mockResolvedValue(undefined);
    delete process.env.INIT_CWD;
  });

  afterEach(() => {
    Object.defineProperty(process.stdout, 'isTTY', {
      value: originalIsTTY,
      writable: true,
      configurable: true,
    });
    if (originalInitCwd !== undefined) {
      process.env.INIT_CWD = originalInitCwd;
    } else {
      delete process.env.INIT_CWD;
    }
    consoleLogSpy.mockRestore();
  });

  it('skips silently when .i18nrc.json exists', async () => {
    mockExistsSync.mockImplementation((p) => String(p).endsWith('.i18nrc.json'));
    await runPostinstall({ cwd: '/fake' });
    expect(mockRunInit).not.toHaveBeenCalled();
  });

  it('skips silently when .i18nrc.js exists', async () => {
    mockExistsSync.mockImplementation((p) => String(p).endsWith('.i18nrc.js'));
    await runPostinstall({ cwd: '/fake' });
    expect(mockRunInit).not.toHaveBeenCalled();
  });

  it('skips silently when .i18nrc.cjs exists', async () => {
    mockExistsSync.mockImplementation((p) => String(p).endsWith('.i18nrc.cjs'));
    await runPostinstall({ cwd: '/fake' });
    expect(mockRunInit).not.toHaveBeenCalled();
  });

  it('skips when process.stdout.isTTY is falsy', async () => {
    Object.defineProperty(process.stdout, 'isTTY', { value: false, writable: true, configurable: true });
    await runPostinstall({ cwd: '/fake' });
    expect(mockRunInit).not.toHaveBeenCalled();
  });

  it('calls runInit when no config exists and isTTY is true', async () => {
    mockExistsSync.mockReturnValue(false);
    await runPostinstall({ cwd: '/fake' });
    expect(mockRunInit).toHaveBeenCalledOnce();
    expect(mockRunInit).toHaveBeenCalledWith({ cwd: '/fake' });
  });

  it('uses INIT_CWD env var as cwd when set', async () => {
    process.env.INIT_CWD = '/from-env';
    await runPostinstall();
    expect(mockRunInit).toHaveBeenCalledWith({ cwd: '/from-env' });
  });

  it('falls back to process.cwd() when INIT_CWD not set', async () => {
    delete process.env.INIT_CWD;
    await runPostinstall();
    expect(mockRunInit).toHaveBeenCalledWith({ cwd: process.cwd() });
  });

  it('prints recovery message and does not throw when runInit errors', async () => {
    mockRunInit.mockRejectedValue(new Error('wizard cancelled'));
    await expect(runPostinstall({ cwd: '/fake' })).resolves.toBeUndefined();
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('npx i18n-boost init'),
    );
  });
});
