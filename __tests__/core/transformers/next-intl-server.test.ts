import { describe, it, expect } from 'vitest';
import { NextIntlServerStrategy } from '../../../src/core/transformers/next-intl-server.js';
import type { TransformContext } from '../../../src/core/transformers/types.js';
import type { I18nBoostConfig } from '../../../src/config/types.js';

function makeConfig(overrides: Partial<I18nBoostConfig['transform']> = {}): I18nBoostConfig {
  return {
    type: 'frontend',
    sourceLocale: 'en-US',
    targetLocales: [],
    include: ['src/**/*.{ts,tsx}'],
    exclude: [],
    outputDir: 'src/locales',
    outputFormat: 'nested',
    preset: 'next-intl',
    provider: { name: 'none' },
    transform: {
      enabled: true,
      importSource: 'next-intl',
      functionName: 't',
      ...overrides,
    },
  };
}

function makeContext(overrides: Partial<I18nBoostConfig['transform']> = {}): TransformContext {
  return {
    config: makeConfig(overrides),
    filePath: '/project/src/page.tsx',
  };
}

const strategy = new NextIntlServerStrategy();

describe('NextIntlServerStrategy', () => {
  // Test 1: basic tt() → t() with default functionName
  it('transforms tt("key") → t("key") with functionName=t', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('greeting');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.changed).toBe(true);
    expect(result.replacements).toBe(1);
    expect(result.source).toContain("t('greeting')");
    expect(result.source).not.toContain("tt('greeting')");
  });

  // Test 2: second arg removed
  it('removes second argument: tt("key", "text") → t("key")', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('greeting', 'Hello there');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.changed).toBe(true);
    expect(result.source).toContain("t('greeting')");
    expect(result.source).not.toContain('Hello there');
  });

  // Test 3: dot paths preserved
  it('preserves dot paths: tt("a.b.c") → t("a.b.c")', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('a.b.c');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("t('a.b.c')");
  });

  // Test 4: remove import { tt } from 'i18n-boost/tt' (unique)
  it("removes `import { tt } from 'i18n-boost/tt'` when tt is the only import", async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).not.toContain("from 'i18n-boost/tt'");
    expect(result.source).not.toContain('from "i18n-boost/tt"');
  });

  // Test 5: remove import { tt } from 'i18n-boost' (unique)
  it("removes `import { tt } from 'i18n-boost'` when tt is the only import", async () => {
    const source = `import { tt } from 'i18n-boost';\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).not.toContain("from 'i18n-boost'");
  });

  // Test 6: adds import { getTranslations } from 'next-intl/server'
  it("adds `import { getTranslations } from 'next-intl/server'` if not present", async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("from 'next-intl/server'");
    expect(result.source).toContain('getTranslations');
  });

  // Test 7: does NOT duplicate import if already exists
  it('does not duplicate import if already present (idempotent imports)', async () => {
    const source = `import { getTranslations } from 'next-intl/server';\nimport { tt } from 'i18n-boost/tt';\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    const count = (result.source.match(/from 'next-intl\/server'/g) ?? []).length;
    expect(count).toBe(1);
  });

  // Test 8: custom functionName honored
  it('honors custom functionName: tt("k") → myT("k")', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('k');\n`;
    const ctx = makeContext({ functionName: 'myT' });
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("myT('k')");
    expect(result.source).not.toMatch(/\btt\('k'\)/);
  });

  // Test 9: shared import - tt first
  it('shared import: `import { tt, foo } from "i18n-boost"` → `import { foo } from "i18n-boost"`', async () => {
    const source = `import { tt, foo } from 'i18n-boost';\nfoo();\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("from 'i18n-boost'");
    expect(result.source).toContain('foo');
    const importLine = result.source.split('\n').find((l) => l.includes("from 'i18n-boost'"));
    expect(importLine).not.toContain('tt');
  });

  // Test 10: shared import - tt at end
  it('shared import: `import { foo, tt } from "i18n-boost"` → `import { foo } from "i18n-boost"`', async () => {
    const source = `import { foo, tt } from 'i18n-boost';\nfoo();\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("from 'i18n-boost'");
    expect(result.source).toContain('foo');
    const importLine = result.source.split('\n').find((l) => l.includes("from 'i18n-boost'"));
    expect(importLine).toBeDefined();
    expect(importLine).not.toContain('tt');
  });

  // Test 11: tt inside block comment NOT touched
  it('does not transform tt() inside block comments /* tt("x") */', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\n/* tt('x') */\nconst y = tt('real');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("/* tt('x') */");
    expect(result.replacements).toBe(1);
  });

  // Test 12: tt inside line comment NOT touched
  it('does not transform tt() inside line comments // tt("x")', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\n// tt('x')\nconst y = tt('real');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("// tt('x')");
    expect(result.replacements).toBe(1);
  });

  // Test 13: tt inside string literal NOT touched
  it('does not transform tt() inside string literals', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst s = "tt('in-string')";\nconst y = tt('real');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain("\"tt('in-string')\"");
    expect(result.replacements).toBe(1);
  });

  // Test 14: idempotence
  it('is idempotent: second run on transformed source returns changed=false', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const first = await strategy.transformFile(source, ctx);
    expect(first.changed).toBe(true);
    const second = await strategy.transformFile(first.source, ctx);
    expect(second.changed).toBe(false);
    expect(second.replacements).toBe(0);
  });

  // Test 15: CRLF preserved
  it('preserves CRLF line endings', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\r\nconst x = tt('key');\r\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).toContain('\r\n');
    expect(result.changed).toBe(true);
  });

  // Test 16: LF preserved
  it('preserves LF line endings', async () => {
    const source = `import { tt } from 'i18n-boost/tt';\nconst x = tt('key');\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.source).not.toContain('\r\n');
    expect(result.changed).toBe(true);
  });

  // Test 17: no-op when no tt()
  it('is no-op (changed=false) when source has no tt( calls', async () => {
    const source = `import { getTranslations } from 'next-intl/server';\nconst t = await getTranslations();\n`;
    const ctx = makeContext();
    const result = await strategy.transformFile(source, ctx);
    expect(result.changed).toBe(false);
    expect(result.replacements).toBe(0);
  });
});
