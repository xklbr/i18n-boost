import { timingSafeEqual, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { flattenObject } from '../core/key-utils.js';
import type { I18nHandlerOptions, BackendSyncResponse } from './types.js';

const MAX_TARGET_LOCALES = 30;
const MAX_FRONTEND_KEYS = 5000;
const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Z][a-zA-Z]{1,7})?$/;

let warnedNoSecret = false;

function safeCompare(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

function isValidBody(
  body: unknown
): body is { targetLocales: string[]; frontendTexts?: Record<string, string> } {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.targetLocales)) return false;
  if (!b.targetLocales.every((l) => typeof l === 'string' && LOCALE_PATTERN.test(l))) return false;
  if (b.frontendTexts !== undefined) {
    if (typeof b.frontendTexts !== 'object' || b.frontendTexts === null) return false;
    if (Array.isArray(b.frontendTexts)) return false;
    const ft = b.frontendTexts as Record<string, unknown>;
    if (!Object.values(ft).every((v) => typeof v === 'string')) return false;
  }
  return true;
}

export class I18nHandlerError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
    this.name = 'I18nHandlerError';
  }
}

async function readFlatJson(filePath: string): Promise<Record<string, string>> {
  try {
    const raw = await readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return flattenObject(parsed);
  } catch {
    return {};
  }
}

export async function handleSync(
  body: unknown,
  options: I18nHandlerOptions & { requestSecret?: string }
): Promise<BackendSyncResponse> {
  // 1. Secret check
  if (options.secret !== undefined) {
    if (options.requestSecret === undefined || !safeCompare(options.requestSecret, options.secret)) {
      throw new I18nHandlerError(401, 'Unauthorized');
    }
  } else if (!warnedNoSecret) {
    warnedNoSecret = true;
    console.warn('[i18n-boost] No secret configured — /sync endpoint is unauthenticated');
  }

  // 2. Validate body
  if (!isValidBody(body)) {
    throw new I18nHandlerError(400, 'Invalid request body');
  }

  const { targetLocales, frontendTexts = {} } = body;

  // 3a. Limit targetLocales count
  if (targetLocales.length > MAX_TARGET_LOCALES) {
    throw new I18nHandlerError(400, `Too many targetLocales (max ${MAX_TARGET_LOCALES})`);
  }

  // 3b. Limit frontendTexts key count
  if (Object.keys(frontendTexts).length > MAX_FRONTEND_KEYS) {
    throw new I18nHandlerError(400, `Too many frontendTexts keys (max ${MAX_FRONTEND_KEYS})`);
  }

  // 4. Read backend's source locale file
  const sourceLocalePath = path.join(options.localesDir, `${options.sourceLocale}.json`);
  const backendKeys = await readFlatJson(sourceLocalePath);

  // 5. Merge backend keys + frontend texts (backend keys win on collision)
  const collisions = Object.keys(frontendTexts).filter((k) => backendKeys[k] !== undefined);
  if (collisions.length > 0) {
    console.warn(
      `[i18n-boost] Key collision(s) — backend wins: ${collisions.join(', ')}`
    );
  }
  const allTexts: Record<string, string> = { ...frontendTexts, ...backendKeys };
  const allKeys = Object.keys(allTexts);
  const allValues = allKeys.map((k) => allTexts[k]);

  // 6. Translate to each target locale
  const locales: Record<string, Record<string, string>> = {};

  for (const targetLocale of targetLocales) {
    try {
      const result = await options.provider.translate({
        texts: allValues,
        sourceLocale: options.sourceLocale,
        targetLocale,
      });
      const translated: Record<string, string> = {};
      for (let i = 0; i < allKeys.length; i++) {
        translated[allKeys[i]] = result.translations[i];
      }
      locales[targetLocale] = translated;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new I18nHandlerError(500, `Translation failed for ${targetLocale}: ${message}`);
    }
  }

  return { sourceKeys: backendKeys, locales };
}
