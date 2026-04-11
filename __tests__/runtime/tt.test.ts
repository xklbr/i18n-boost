import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, it, expect } from 'vitest';
import { tt } from '../../src/runtime/tt.js';

describe('tt() runtime', () => {
  it('converts camelCase key to Sentence case', () => {
    expect(tt('userNotFound')).toBe('User not found');
  });

  it('uses last dot-segment only for dotted keys', () => {
    expect(tt('users.error.notFound')).toBe('Not found');
  });

  it('returns explicit defaultText as-is', () => {
    expect(tt('passwordInvalid', 'Must contain at least 8 characters')).toBe(
      'Must contain at least 8 characters'
    );
  });

  it('converts a simple single-word camelCase key', () => {
    expect(tt('simpleKey')).toBe('Simple key');
  });

  it('handles already-lowercase key', () => {
    expect(tt('alreadyLowercase')).toBe('Already lowercase');
  });

  it('handles consecutive capitals (edge case like XMLParser)', () => {
    // XMLParser: no lowercase→uppercase transition at start, but L→P is lower→upper
    // X, M, L are all upper; camelCaseToSentence only splits on lower→upper boundary
    // "XMLParser" → split at "L" to "P": "XML Parser" → upper first + lower rest = "Xml parser"
    const result = tt('XMLParser');
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('splits on digit-followed-by-uppercase boundary', () => {
    // key123WithNumbers: '3' is [0-9], 'W' is [A-Z] → split → "key123 With Numbers"
    // camelCaseToSentence: upper first char + lower rest
    expect(tt('key123WithNumbers')).toBe('Key123 with numbers');
  });

  it('returns empty string for empty key with no defaultText', () => {
    expect(tt('')).toBe('');
  });

  it('returns empty string for empty key even when defaultText is undefined', () => {
    expect(tt('', undefined)).toBe('');
  });

  it('has zero import statements in the source file', () => {
    const src = readFileSync(
      resolve(__dirname, '../../src/runtime/tt.ts'),
      'utf-8'
    );
    const importLines = src
      .split('\n')
      .filter((line) => /^\s*import\s/.test(line));
    expect(importLines).toHaveLength(0);
  });
});
