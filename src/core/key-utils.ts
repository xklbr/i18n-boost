/**
 * key-utils.ts
 * Utility functions for key manipulation used by the scanner and generator.
 */

/**
 * Converts a camelCase string to "Sentence case".
 * Example: 'userNotFound' → 'User not found'
 */
export function camelCaseToSentence(str: string): string {
  const spaced = str.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/**
 * Deterministic djb2 hash for change tracking.
 * Returns an 8-character hex string.
 */
export function hashString(str: string): string {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
    hash = hash >>> 0; // keep as uint32
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Mutates `obj` by setting a nested value at the given key path.
 * Example: setNestedValue({}, 'auth.login.title', 'Welcome')
 *   → { auth: { login: { title: 'Welcome' } } }
 */
export function setNestedValue(
  obj: Record<string, unknown>,
  keyPath: string,
  value: string,
  separator = '.',
): void {
  const keys = keyPath.split(separator);
  let current: Record<string, unknown> = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (
      current[key] === undefined ||
      current[key] === null ||
      typeof current[key] !== 'object'
    ) {
      current[key] = {};
    }
    current = current[key] as Record<string, unknown>;
  }
  current[keys[keys.length - 1]] = value;
}

/**
 * Retrieves a nested value at the given key path.
 * Returns `undefined` if the path does not exist.
 */
export function getNestedValue(
  obj: Record<string, unknown>,
  keyPath: string,
  separator = '.',
): string | undefined {
  const keys = keyPath.split(separator);
  let current: unknown = obj;
  for (const key of keys) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  if (typeof current === 'string') {
    return current;
  }
  return undefined;
}

/**
 * Flattens a nested object to flat dot-path keys.
 * Example: { auth: { login: { title: 'Welcome' } } }
 *   → { 'auth.login.title': 'Welcome' }
 */
export function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
  separator = '.',
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}${separator}${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const nested = flattenObject(
        value as Record<string, unknown>,
        fullKey,
        separator,
      );
      Object.assign(result, nested);
    } else if (typeof value === 'string') {
      result[fullKey] = value;
    }
  }
  return result;
}

/**
 * Converts flat dot-path keys back to a nested object.
 * Inverse of flattenObject.
 */
export function unflattenObject(
  flat: Record<string, string>,
  separator = '.',
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [keyPath, value] of Object.entries(flat)) {
    setNestedValue(result, keyPath, value, separator);
  }
  return result;
}
