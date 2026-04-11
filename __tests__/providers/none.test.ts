import { describe, it, expect } from 'vitest';
import { NoneProvider } from '../../src/providers/none.js';

describe('NoneProvider', () => {
  const provider = new NoneProvider();

  it('has name "none"', () => {
    expect(provider.name).toBe('none');
  });

  it('returns all input texts unchanged', async () => {
    const result = await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });
    expect(result.translations).toEqual(['Hello', 'World']);
  });

  it('preserves order of texts', async () => {
    const texts = ['First', 'Second', 'Third'];
    const result = await provider.translate({
      texts,
      sourceLocale: 'en-US',
      targetLocale: 'fr-FR',
    });
    expect(result.translations).toEqual(['First', 'Second', 'Third']);
  });

  it('returns empty array for empty input', async () => {
    const result = await provider.translate({
      texts: [],
      sourceLocale: 'en-US',
      targetLocale: 'de-DE',
    });
    expect(result.translations).toEqual([]);
  });

  it('satisfies translations.length === texts.length invariant', async () => {
    const texts = ['a', 'b', 'c', 'd', 'e'];
    const result = await provider.translate({
      texts,
      sourceLocale: 'en-US',
      targetLocale: 'pt-BR',
    });
    expect(result.translations.length).toBe(texts.length);
  });

  it('returns a copy, not the original array reference', async () => {
    const texts = ['Hello'];
    const result = await provider.translate({
      texts,
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });
    expect(result.translations).not.toBe(texts);
  });
});
