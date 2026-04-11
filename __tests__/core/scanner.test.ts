import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import { scanSourceFiles, ScannedEntry } from '../../src/core/scanner';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/scanner');

function fixtureOptions(
  patterns: string | string[],
  extra: Partial<{ exclude: string[] }> = {},
) {
  return {
    include: Array.isArray(patterns) ? patterns : [patterns],
    exclude: extra.exclude ?? [],
    cwd: FIXTURES_DIR,
  };
}

// Sort entries by key for deterministic assertions
function byKey(entries: ScannedEntry[]) {
  return [...entries].sort((a, b) => a.key.localeCompare(b.key));
}

// ---------------------------------------------------------------------------
// 1. basic.ts — two plain keys, generatedText from camelCaseToSentence
// ---------------------------------------------------------------------------
describe('basic.ts', () => {
  it('finds 2 entries with correct keys', async () => {
    const entries = await scanSourceFiles(fixtureOptions('basic.ts'));
    expect(entries).toHaveLength(2);
    const keys = new Set(entries.map((e) => e.key));
    expect(keys).toContain('userNotFound');
    expect(keys).toContain('loginTitle');
  });

  it('computes generatedText via camelCaseToSentence', async () => {
    const entries = byKey(await scanSourceFiles(fixtureOptions('basic.ts')));
    // 'loginTitle' → 'Login title'
    const loginTitle = entries.find((e) => e.key === 'loginTitle')!;
    expect(loginTitle.generatedText).toBe('Login title');
    // 'userNotFound' → 'User not found'
    const userNotFound = entries.find((e) => e.key === 'userNotFound')!;
    expect(userNotFound.generatedText).toBe('User not found');
  });

  it('sets defaultText to undefined for keys without explicit text', async () => {
    const entries = await scanSourceFiles(fixtureOptions('basic.ts'));
    expect(entries.every((e) => e.defaultText === undefined)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 2. dotted-keys.ts — generatedText uses last dot-segment
// ---------------------------------------------------------------------------
describe('dotted-keys.ts', () => {
  it('finds 2 entries', async () => {
    const entries = await scanSourceFiles(fixtureOptions('dotted-keys.ts'));
    expect(entries).toHaveLength(2);
  });

  it('generatedText uses the last dot-segment', async () => {
    const entries = await scanSourceFiles(fixtureOptions('dotted-keys.ts'));
    const title = entries.find((e) => e.key === 'auth.login.title')!;
    expect(title.generatedText).toBe('Title');
    const subtitle = entries.find((e) => e.key === 'auth.login.subtitle')!;
    expect(subtitle.generatedText).toBe('Subtitle');
  });
});

// ---------------------------------------------------------------------------
// 3. explicit-text.ts — generatedText equals defaultText
// ---------------------------------------------------------------------------
describe('explicit-text.ts', () => {
  it('finds 2 entries', async () => {
    const entries = await scanSourceFiles(fixtureOptions('explicit-text.ts'));
    expect(entries).toHaveLength(2);
  });

  it('generatedText equals defaultText exactly', async () => {
    const entries = await scanSourceFiles(fixtureOptions('explicit-text.ts'));
    const welcome = entries.find((e) => e.key === 'welcomeMessage')!;
    expect(welcome.defaultText).toBe('Welcome to our app');
    expect(welcome.generatedText).toBe('Welcome to our app');

    const error = entries.find((e) => e.key === 'errorTitle')!;
    expect(error.defaultText).toBe('Something went wrong');
    expect(error.generatedText).toBe('Something went wrong');
  });
});

// ---------------------------------------------------------------------------
// 4. mixed.tsx — 4 entries; double-quotes and backtick variants work
// ---------------------------------------------------------------------------
describe('mixed.tsx', () => {
  it('finds 4 entries', async () => {
    const entries = await scanSourceFiles(fixtureOptions('mixed.tsx'));
    expect(entries).toHaveLength(4);
  });

  it('handles single-quote, double-quote, and backtick keys', async () => {
    const entries = await scanSourceFiles(fixtureOptions('mixed.tsx'));
    const keys = new Set(entries.map((e) => e.key));
    expect(keys).toContain('pageTitle');
    expect(keys).toContain('loadingText');
    expect(keys).toContain('doubleQuotes');
    expect(keys).toContain('backtick');
  });

  it('correctly captures defaultText for pageTitle', async () => {
    const entries = await scanSourceFiles(fixtureOptions('mixed.tsx'));
    const pageTitle = entries.find((e) => e.key === 'pageTitle')!;
    expect(pageTitle.defaultText).toBe('My Page');
    expect(pageTitle.generatedText).toBe('My Page');
  });

  it('generatedText for loadingText uses camelCaseToSentence', async () => {
    const entries = await scanSourceFiles(fixtureOptions('mixed.tsx'));
    const loading = entries.find((e) => e.key === 'loadingText')!;
    expect(loading.generatedText).toBe('Loading text');
  });
});

// ---------------------------------------------------------------------------
// 5. comments.ts — keys inside comments NOT found; realKey and anotherKey ARE
// ---------------------------------------------------------------------------
describe('comments.ts', () => {
  it('does NOT capture keys inside line comments', async () => {
    const entries = await scanSourceFiles(fixtureOptions('comments.ts'));
    expect(entries.map((e) => e.key)).not.toContain('notScanned');
  });

  it('does NOT capture keys inside block comments', async () => {
    const entries = await scanSourceFiles(fixtureOptions('comments.ts'));
    expect(entries.map((e) => e.key)).not.toContain('alsoNotScanned');
    expect(entries.map((e) => e.key)).not.toContain('multilineIgnored');
  });

  it('DOES capture realKey and anotherKey', async () => {
    const entries = await scanSourceFiles(fixtureOptions('comments.ts'));
    const keys = entries.map((e) => e.key);
    expect(keys).toContain('realKey');
    expect(keys).toContain('anotherKey');
  });

  it('finds exactly 2 entries', async () => {
    const entries = await scanSourceFiles(fixtureOptions('comments.ts'));
    expect(entries).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// 6. dynamic-keys.ts — tt(variable) NOT captured; staticKey IS found
// ---------------------------------------------------------------------------
describe('dynamic-keys.ts', () => {
  it('does NOT capture tt(key) where key is a variable', async () => {
    const entries = await scanSourceFiles(fixtureOptions('dynamic-keys.ts'));
    // The variable `key` is not a string literal, so it should not be captured
    expect(entries.map((e) => e.key)).not.toContain('dynamic');
  });

  it('DOES capture staticKey', async () => {
    const entries = await scanSourceFiles(fixtureOptions('dynamic-keys.ts'));
    expect(entries.map((e) => e.key)).toContain('staticKey');
  });

  it('finds exactly 1 entry', async () => {
    const entries = await scanSourceFiles(fixtureOptions('dynamic-keys.ts'));
    expect(entries).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// 7. interpolation.ts — interpolation markers preserved in generatedText
// ---------------------------------------------------------------------------
describe('interpolation.ts', () => {
  it('preserves {{name}} interpolation marker exactly', async () => {
    const entries = await scanSourceFiles(fixtureOptions('interpolation.ts'));
    const greeting = entries.find((e) => e.key === 'greeting')!;
    expect(greeting.generatedText).toBe('Hello {{name}}');
  });

  it('preserves ICU plural syntax exactly', async () => {
    const entries = await scanSourceFiles(fixtureOptions('interpolation.ts'));
    const itemCount = entries.find((e) => e.key === 'itemCount')!;
    expect(itemCount.generatedText).toBe(
      '{count, plural, one {# item} other {# items}}',
    );
  });
});

// ---------------------------------------------------------------------------
// 8. Deduplication
// ---------------------------------------------------------------------------
describe('deduplication', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scanner-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('same key twice with SAME text → 1 entry, no warning', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'a.ts'),
      "const a = tt('dupKey', 'Hello');\n",
    );
    await fs.writeFile(
      path.join(tmpDir, 'b.ts'),
      "const b = tt('dupKey', 'Hello');\n",
    );
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const entries = await scanSourceFiles({
      include: ['*.ts'],
      exclude: [],
      cwd: tmpDir,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].key).toBe('dupKey');
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('same key with DIFFERENT text → 1 entry + console.warn', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'a.ts'),
      "const a = tt('dupKey', 'Hello');\n",
    );
    await fs.writeFile(
      path.join(tmpDir, 'b.ts'),
      "const b = tt('dupKey', 'World');\n",
    );
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const entries = await scanSourceFiles({
      include: ['*.ts'],
      exclude: [],
      cwd: tmpDir,
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].generatedText).toBe('Hello'); // first occurrence wins
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy.mock.calls[0][0]).toContain('dupKey');
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 9. Line and column numbers
// ---------------------------------------------------------------------------
describe('line and column', () => {
  it('line is >= 1 and column is >= 1 for all entries in basic.ts', async () => {
    const entries = await scanSourceFiles(fixtureOptions('basic.ts'));
    for (const entry of entries) {
      expect(entry.line).toBeGreaterThanOrEqual(1);
      expect(entry.column).toBeGreaterThanOrEqual(1);
    }
  });

  it('userNotFound is on line 2 in basic.ts', async () => {
    const entries = await scanSourceFiles(fixtureOptions('basic.ts'));
    const entry = entries.find((e) => e.key === 'userNotFound')!;
    expect(entry.line).toBe(2);
  });

  it('loginTitle is on line 3 in basic.ts', async () => {
    const entries = await scanSourceFiles(fixtureOptions('basic.ts'));
    const entry = entries.find((e) => e.key === 'loginTitle')!;
    expect(entry.line).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// 10. include / exclude patterns
// ---------------------------------------------------------------------------
describe('include/exclude patterns', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scanner-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('exclude pattern filters out spec files', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'app.ts'),
      "const a = tt('appKey');\n",
    );
    await fs.writeFile(
      path.join(tmpDir, 'app.spec.ts'),
      "const b = tt('specKey');\n",
    );

    const entries = await scanSourceFiles({
      include: ['*.ts'],
      exclude: ['*.spec.ts'],
      cwd: tmpDir,
    });

    const keys = entries.map((e) => e.key);
    expect(keys).toContain('appKey');
    expect(keys).not.toContain('specKey');
  });

  it('include pattern restricts to matching files', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'main.ts'),
      "const a = tt('tsKey');\n",
    );
    await fs.writeFile(
      path.join(tmpDir, 'main.js'),
      "const a = tt('jsKey');\n",
    );

    const entries = await scanSourceFiles({
      include: ['*.ts'],
      exclude: [],
      cwd: tmpDir,
    });

    const keys = entries.map((e) => e.key);
    expect(keys).toContain('tsKey');
    expect(keys).not.toContain('jsKey');
  });
});

// ---------------------------------------------------------------------------
// 11. Empty result for directory with no tt() calls
// ---------------------------------------------------------------------------
describe('empty result', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scanner-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('returns empty array when no tt() calls exist', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'no-calls.ts'),
      "const x = 'hello';\nconst y = 42;\n",
    );

    const entries = await scanSourceFiles({
      include: ['*.ts'],
      exclude: [],
      cwd: tmpDir,
    });

    expect(entries).toHaveLength(0);
  });

  it('returns empty array for an empty directory (no matching files)', async () => {
    const entries = await scanSourceFiles({
      include: ['*.ts'],
      exclude: [],
      cwd: tmpDir,
    });

    expect(entries).toHaveLength(0);
  });
});
