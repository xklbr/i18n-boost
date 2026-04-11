import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import pc from 'picocolors';
import { type I18nBoostConfig, type ProviderConfig, type TransformConfig, DEFAULT_CONFIG } from './types.js';

// ── Language codes ────────────────────────────────────────────────────────────

interface LangEntry {
  code: string;
  native_name: string;
  english_name: string;
}

function loadSupportedLocales(): string[] {
  try {
    // Resolve relative to this file at runtime (works for both src and dist)
    const localesPath = new URL('../locales/languages.json', import.meta.url);
    const raw = fs.readFileSync(localesPath, 'utf-8');
    const entries: LangEntry[] = JSON.parse(raw);
    return entries.map((e) => e.code);
  } catch (err) {
    throw new Error(
      `i18n-boost: failed to load supported locales from languages.json. ` +
      `The package may be installed incorrectly. (${String(err)})`
    );
  }
}

const SUPPORTED_LOCALES: string[] = loadSupportedLocales();

// ── Deep merge ────────────────────────────────────────────────────────────────

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function deepMerge<T extends Record<string, unknown>>(defaults: T, overrides: Partial<T>): T {
  const result: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(overrides) as (keyof T)[]) {
    const ov = overrides[key];
    const dv = defaults[key];
    if (isPlainObject(ov) && isPlainObject(dv)) {
      result[key as string] = deepMerge(dv as Record<string, unknown>, ov as Record<string, unknown>);
    } else if (ov !== undefined) {
      result[key as string] = ov;
    }
  }
  return result as T;
}

// ── resolveConfigPath ─────────────────────────────────────────────────────────

/**
 * Search for a config file in `cwd` using the canonical lookup order:
 *   1. .i18nrc.json
 *   2. .i18nrc.js
 *   3. .i18nrc.cjs
 *   4. package.json (only when it has an "i18n-boost" key)
 *
 * Returns the absolute path of the first match, or null.
 */
export function resolveConfigPath(cwd: string): string | null {
  const candidates = ['.i18nrc.json', '.i18nrc.js', '.i18nrc.cjs'];
  for (const name of candidates) {
    const full = path.join(cwd, name);
    if (fs.existsSync(full)) {
      return full;
    }
  }

  // Check package.json last — only if it contains "i18n-boost" key
  const pkgPath = path.join(cwd, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(pkg, 'i18n-boost')) {
        return pkgPath;
      }
    } catch {
      // malformed package.json — skip
    }
  }

  return null;
}

// ── loadConfig ────────────────────────────────────────────────────────────────

/**
 * Load, merge with defaults, validate, and return the resolved config.
 */
export async function loadConfig(cwd: string): Promise<I18nBoostConfig> {
  const configPath = resolveConfigPath(cwd);
  if (configPath === null) {
    return DEFAULT_CONFIG;
  }

  let raw: unknown;

  if (configPath.endsWith('.json')) {
    if (path.basename(configPath) === 'package.json') {
      // package.json: extract the "i18n-boost" key
      const pkg = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Record<string, unknown>;
      raw = pkg['i18n-boost'];
    } else {
      // .i18nrc.json
      raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    }
  } else {
    // .i18nrc.js / .i18nrc.cjs — load as CommonJS module
    const require = createRequire(pathToFileURL(configPath).href);
    raw = require(configPath);
  }

  // Deep-merge user config onto defaults (user wins, missing keys fall back)
  const merged = deepMerge(
    DEFAULT_CONFIG as unknown as Record<string, unknown>,
    (raw ?? {}) as Record<string, unknown>,
  ) as unknown as I18nBoostConfig;

  return validateConfig(merged);
}

// ── validateConfig ────────────────────────────────────────────────────────────

/**
 * Validate a (possibly user-supplied) config object and return a fully-typed
 * I18nBoostConfig.  Throws descriptive errors for invalid values.
 */
export function validateConfig(raw: unknown): I18nBoostConfig {
  if (!isPlainObject(raw)) {
    throw new Error('Config must be a plain object.');
  }

  // ── type ──────────────────────────────────────────────────────────────────
  const type = (raw['type'] ?? DEFAULT_CONFIG.type) as unknown;
  if (type !== 'backend' && type !== 'frontend') {
    throw new Error(`Invalid type '${String(type)}'. Must be 'backend' or 'frontend'.`);
  }

  // ── sourceLocale ──────────────────────────────────────────────────────────
  const sourceLocale = (raw['sourceLocale'] ?? DEFAULT_CONFIG.sourceLocale) as unknown;
  if (typeof sourceLocale !== 'string' || sourceLocale.trim() === '') {
    throw new Error(`sourceLocale must be a non-empty string.`);
  }
  if (!SUPPORTED_LOCALES.includes(sourceLocale)) {
    throw new Error(
      `Invalid sourceLocale '${sourceLocale}'. Must be a BCP-47 code from the supported list (e.g. "en-US", "es-ES").`,
    );
  }

  // ── targetLocales ─────────────────────────────────────────────────────────
  const targetLocales = (raw['targetLocales'] ?? DEFAULT_CONFIG.targetLocales) as unknown;
  if (!Array.isArray(targetLocales)) {
    throw new Error(`targetLocales must be an array of BCP-47 locale codes.`);
  }
  for (const code of targetLocales) {
    if (typeof code !== 'string' || !SUPPORTED_LOCALES.includes(code)) {
      throw new Error(
        `Invalid targetLocale '${String(code)}'. Must be a BCP-47 code from the supported list.`,
      );
    }
  }
  if ((targetLocales as string[]).includes(sourceLocale)) {
    throw new Error(
      `sourceLocale '${sourceLocale}' cannot be in targetLocales.`,
    );
  }

  // ── include ───────────────────────────────────────────────────────────────
  const include = (raw['include'] ?? DEFAULT_CONFIG.include) as unknown;
  if (!Array.isArray(include) || include.length === 0) {
    throw new Error(`include must be a non-empty array of glob strings.`);
  }
  for (const p of include) {
    if (typeof p !== 'string') {
      throw new Error(`Each entry in include must be a string.`);
    }
  }

  // ── exclude ───────────────────────────────────────────────────────────────
  const exclude = (raw['exclude'] ?? DEFAULT_CONFIG.exclude) as unknown;
  if (!Array.isArray(exclude)) {
    throw new Error(`exclude must be an array of glob strings.`);
  }
  for (const p of exclude) {
    if (typeof p !== 'string') {
      throw new Error(`Each entry in exclude must be a string.`);
    }
  }

  // ── outputDir ─────────────────────────────────────────────────────────────
  const outputDirRaw = (raw['outputDir'] ?? DEFAULT_CONFIG.outputDir) as unknown;
  if (typeof outputDirRaw !== 'string') {
    throw new Error(`outputDir must be a non-empty string.`);
  }
  const outputDir = outputDirRaw.trim();
  if (!outputDir) {
    throw new Error(`outputDir must be a non-empty string.`);
  }

  // ── preset ────────────────────────────────────────────────────────────────
  const preset = (raw['preset'] ?? DEFAULT_CONFIG.preset) as unknown;
  if (preset !== 'i18next' && preset !== 'next-intl') {
    throw new Error(`preset must be "i18next" or "next-intl". Got: '${String(preset)}'.`);
  }

  // ── provider ──────────────────────────────────────────────────────────────
  const providerRaw = (raw['provider'] ?? DEFAULT_CONFIG.provider) as unknown;
  if (!isPlainObject(providerRaw)) {
    throw new Error(`provider must be an object with at least a "name" field.`);
  }
  const validProviderNames = ['anthropic', 'openai', 'deepl', 'libre-translate', 'backend', 'none'];
  const providerName = providerRaw['name'] as unknown;
  if (!validProviderNames.includes(providerName as string)) {
    throw new Error(
      `provider.name must be one of: ${validProviderNames.map((n) => `"${n}"`).join(', ')}. Got: '${String(providerName)}'.`,
    );
  }
  if (providerName === 'backend' && !providerRaw['url']) {
    throw new Error(`provider.url is required when provider.name is 'backend'.`);
  }
  const provider: ProviderConfig = {
    name: providerName as ProviderConfig['name'],
    ...(providerRaw['model'] !== undefined ? { model: String(providerRaw['model']) } : {}),
    ...(providerRaw['baseUrl'] !== undefined ? { baseUrl: String(providerRaw['baseUrl']) } : {}),
    ...(providerRaw['apiUrl'] !== undefined ? { apiUrl: String(providerRaw['apiUrl']) } : {}),
    ...(providerRaw['url'] !== undefined ? { url: String(providerRaw['url']) } : {}),
    ...(providerRaw['secret'] !== undefined ? { secret: String(providerRaw['secret']) } : {}),
  };

  // ── transform ─────────────────────────────────────────────────────────────
  const transformRaw = (raw['transform'] ?? DEFAULT_CONFIG.transform) as unknown;
  if (!isPlainObject(transformRaw)) {
    throw new Error(`transform must be an object.`);
  }
  const transformEnabled = transformRaw['enabled'] ?? DEFAULT_CONFIG.transform.enabled;
  if (typeof transformEnabled !== 'boolean') {
    throw new Error(`transform.enabled must be a boolean. Got: '${String(transformEnabled)}'.`);
  }
  const transform: TransformConfig = {
    enabled: transformEnabled,
    importSource:
      typeof transformRaw['importSource'] === 'string'
        ? transformRaw['importSource']
        : DEFAULT_CONFIG.transform.importSource,
    functionName:
      typeof transformRaw['functionName'] === 'string'
        ? transformRaw['functionName']
        : DEFAULT_CONFIG.transform.functionName,
  };

  // ── Additional cross-field validations ────────────────────────────────────

  // Warn if backend type has non-empty targetLocales
  if (type === 'backend' && (targetLocales as string[]).length > 0) {
    console.warn(
      pc.yellow(
        'Backend projects only use sourceLocale. targetLocales will be ignored.',
      ),
    );
  }

  return {
    type,
    sourceLocale,
    targetLocales: targetLocales as string[],
    include: include as string[],
    exclude: exclude as string[],
    outputDir,
    preset,
    provider,
    transform,
  };
}
