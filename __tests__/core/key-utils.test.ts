import { describe, it, expect } from 'vitest';
import {
  camelCaseToSentence,
  hashString,
  setNestedValue,
  getNestedValue,
  flattenObject,
  unflattenObject,
} from '../../src/core/key-utils';

// ---------------------------------------------------------------------------
// camelCaseToSentence
// ---------------------------------------------------------------------------
describe('camelCaseToSentence', () => {
  it('converts userNotFound to "User not found"', () => {
    expect(camelCaseToSentence('userNotFound')).toBe('User not found');
  });

  it('converts simpleKey to "Simple key"', () => {
    expect(camelCaseToSentence('simpleKey')).toBe('Simple key');
  });

  it('converts alreadyLower to "Already lower"', () => {
    expect(camelCaseToSentence('alreadyLower')).toBe('Already lower');
  });

  it('returns empty string for empty input', () => {
    expect(camelCaseToSentence('')).toBe('');
  });

  it('capitalizes a single lowercase word', () => {
    expect(camelCaseToSentence('hello')).toBe('Hello');
  });

  it('handles a single uppercase word', () => {
    expect(camelCaseToSentence('HELLO')).toBe('Hello');
  });

  it('converts multiple humps correctly', () => {
    // The regex only splits on lowercase→uppercase transitions, so
    // 'thisIsALongKey' → 'this Is Along Key' (A and L are both uppercase,
    // no split between them), then lowercased → 'This is along key'
    expect(camelCaseToSentence('thisIsALongKey')).toBe('This is along key');
  });

  it('converts three separate humps correctly', () => {
    expect(camelCaseToSentence('firstName')).toBe('First name');
    expect(camelCaseToSentence('lastLoginDate')).toBe('Last login date');
  });

  it('handles digits before uppercase letters', () => {
    expect(camelCaseToSentence('error404NotFound')).toBe('Error404 not found');
  });
});

// ---------------------------------------------------------------------------
// hashString
// ---------------------------------------------------------------------------
describe('hashString', () => {
  it('returns same hash for same input (deterministic)', () => {
    expect(hashString('hello')).toBe(hashString('hello'));
  });

  it('returns known golden value for "hello" (guards against algorithm drift)', () => {
    // djb2 of 'hello' = 0a9cede7 — if this fails, the hash algorithm changed
    // which would invalidate all persisted .i18n-meta.json checksums
    expect(hashString('hello')).toBe('0a9cede7');
  });

  it('returns different hashes for different inputs', () => {
    expect(hashString('hello')).not.toBe(hashString('world'));
  });

  it('returns an 8-character hex string', () => {
    const result = hashString('test');
    expect(result).toMatch(/^[0-9a-f]{8}$/);
  });

  it('returns a valid 8-char hex for empty string', () => {
    const result = hashString('');
    expect(result).toMatch(/^[0-9a-f]{8}$/);
  });

  it('handles long strings', () => {
    const longStr = 'a'.repeat(10000);
    const result = hashString(longStr);
    expect(result).toMatch(/^[0-9a-f]{8}$/);
  });

  it('different strings produce different hashes (spot check)', () => {
    const hashes = new Set(['foo', 'bar', 'baz', 'qux'].map(hashString));
    expect(hashes.size).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// setNestedValue
// ---------------------------------------------------------------------------
describe('setNestedValue', () => {
  it('sets a simple (single-level) path', () => {
    const obj: Record<string, unknown> = {};
    setNestedValue(obj, 'title', 'Hello');
    expect(obj).toEqual({ title: 'Hello' });
  });

  it('sets a two-level path', () => {
    const obj: Record<string, unknown> = {};
    setNestedValue(obj, 'auth.title', 'Login');
    expect(obj).toEqual({ auth: { title: 'Login' } });
  });

  it('sets a three-level path', () => {
    const obj: Record<string, unknown> = {};
    setNestedValue(obj, 'auth.login.title', 'Welcome');
    expect(obj).toEqual({ auth: { login: { title: 'Welcome' } } });
  });

  it('overwrites an existing value', () => {
    const obj: Record<string, unknown> = { auth: { login: { title: 'Old' } } };
    setNestedValue(obj, 'auth.login.title', 'New');
    expect((obj as any).auth.login.title).toBe('New');
  });

  it('uses a custom separator', () => {
    const obj: Record<string, unknown> = {};
    setNestedValue(obj, 'auth/login/title', 'Welcome', '/');
    expect(obj).toEqual({ auth: { login: { title: 'Welcome' } } });
  });

  it('replaces a non-object intermediate value with an object', () => {
    const obj: Record<string, unknown> = { auth: 'not-an-object' };
    setNestedValue(obj, 'auth.title', 'Replaced');
    expect(obj).toEqual({ auth: { title: 'Replaced' } });
  });

  it('merges sibling keys at the same level', () => {
    const obj: Record<string, unknown> = {};
    setNestedValue(obj, 'auth.login', 'Login');
    setNestedValue(obj, 'auth.logout', 'Logout');
    expect(obj).toEqual({ auth: { login: 'Login', logout: 'Logout' } });
  });
});

// ---------------------------------------------------------------------------
// getNestedValue
// ---------------------------------------------------------------------------
describe('getNestedValue', () => {
  const nested = { auth: { login: { title: 'Welcome' } } };

  it('retrieves a deeply nested value', () => {
    expect(getNestedValue(nested, 'auth.login.title')).toBe('Welcome');
  });

  it('returns undefined when path resolves to an object (not a string)', () => {
    // auth.login is an object, not a string → should return undefined
    expect(getNestedValue(nested, 'auth.login')).toBeUndefined();
  });

  it('returns undefined for a missing leaf key', () => {
    expect(getNestedValue(nested, 'auth.login.missing')).toBeUndefined();
  });

  it('returns undefined for a missing intermediate key', () => {
    expect(getNestedValue(nested, 'auth.register.title')).toBeUndefined();
  });

  it('returns undefined for a completely missing top-level key', () => {
    expect(getNestedValue(nested, 'unknown')).toBeUndefined();
  });

  it('uses a custom separator', () => {
    expect(getNestedValue(nested, 'auth/login/title', '/')).toBe('Welcome');
  });

  it('returns value from a flat (single-key) path', () => {
    const obj = { greeting: 'Hello' };
    expect(getNestedValue(obj, 'greeting')).toBe('Hello');
  });
});

// ---------------------------------------------------------------------------
// flattenObject
// ---------------------------------------------------------------------------
describe('flattenObject', () => {
  it('flattens a 1-level-deep object', () => {
    const obj = { title: 'Hello', body: 'World' };
    expect(flattenObject(obj)).toEqual({ title: 'Hello', body: 'World' });
  });

  it('flattens a 3-level-deep object', () => {
    const obj = { auth: { login: { title: 'Welcome' } } };
    expect(flattenObject(obj)).toEqual({ 'auth.login.title': 'Welcome' });
  });

  it('handles an empty object', () => {
    expect(flattenObject({})).toEqual({});
  });

  it('uses a custom separator', () => {
    const obj = { auth: { title: 'Login' } };
    expect(flattenObject(obj, '', '/')).toEqual({ 'auth/title': 'Login' });
  });

  it('handles multiple sibling keys', () => {
    const obj = { a: { b: '1', c: '2' }, d: '3' };
    expect(flattenObject(obj)).toEqual({ 'a.b': '1', 'a.c': '2', d: '3' });
  });

  it('ignores array values (only flattens string leaves)', () => {
    const obj = { tags: ['a', 'b'], name: 'test' } as Record<string, unknown>;
    expect(flattenObject(obj)).toEqual({ name: 'test' });
  });
});

// ---------------------------------------------------------------------------
// unflattenObject
// ---------------------------------------------------------------------------
describe('unflattenObject', () => {
  it('reconstructs a nested object from flat keys', () => {
    const flat = { 'auth.login.title': 'Welcome' };
    expect(unflattenObject(flat)).toEqual({ auth: { login: { title: 'Welcome' } } });
  });

  it('handles an empty flat object', () => {
    expect(unflattenObject({})).toEqual({});
  });

  it('handles flat (single-segment) keys', () => {
    const flat = { title: 'Hello', body: 'World' };
    expect(unflattenObject(flat)).toEqual({ title: 'Hello', body: 'World' });
  });

  it('uses a custom separator', () => {
    const flat = { 'auth/login/title': 'Welcome' };
    expect(unflattenObject(flat, '/')).toEqual({
      auth: { login: { title: 'Welcome' } },
    });
  });

  it('round-trips with flattenObject (nested → flat → nested)', () => {
    const original = {
      auth: { login: { title: 'Login', subtitle: 'Welcome back' }, logout: 'Logout' },
      home: { greeting: 'Hello' },
    };
    const flat = flattenObject(original);
    expect(unflattenObject(flat)).toEqual(original);
  });

  it('round-trips with flattenObject (flat → nested → flat)', () => {
    const flat = {
      'auth.login.title': 'Login',
      'auth.login.subtitle': 'Welcome back',
      'auth.logout': 'Logout',
      'home.greeting': 'Hello',
    };
    const nested = unflattenObject(flat);
    expect(flattenObject(nested as Record<string, unknown>)).toEqual(flat);
  });
});
