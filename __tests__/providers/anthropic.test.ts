import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AnthropicProvider } from '../../src/providers/anthropic.js';

vi.mock('@anthropic-ai/sdk', () => {
  const create = vi.fn().mockResolvedValue({
    content: [{ type: 'text', text: '{"0":"Hola","1":"Mundo"}' }],
  });
  return {
    Anthropic: vi.fn().mockImplementation(() => ({
      messages: { create },
    })),
  };
});

describe('AnthropicProvider', () => {
  let createMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const mod = await import('@anthropic-ai/sdk');
    // @ts-expect-error mock
    const instance = new mod.Anthropic();
    createMock = instance.messages.create;
    createMock.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('has name "anthropic"', () => {
    const provider = new AnthropicProvider('test-key');
    expect(provider.name).toBe('anthropic');
  });

  it('uses default model claude-haiku-4-5-20251001', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"0":"Hola"}' }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const call = createMock.mock.calls[0][0];
    expect(call.model).toBe('claude-haiku-4-5-20251001');
  });

  it('uses custom model when provided', async () => {
    const provider = new AnthropicProvider('test-key', 'claude-opus-4-6');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"0":"Hola"}' }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const call = createMock.mock.calls[0][0];
    expect(call.model).toBe('claude-opus-4-6');
  });

  it('sends texts to Anthropic and returns translated strings', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"0":"Hola","1":"Mundo"}' }],
    });

    const result = await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola', 'Mundo']);
  });

  it('preserves order of translations', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"2":"Tercero","0":"Primero","1":"Segundo"}' }],
    });

    const result = await provider.translate({
      texts: ['First', 'Second', 'Third'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Primero', 'Segundo', 'Tercero']);
  });

  it('includes source and target locale in prompt', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"0":"Bonjour"}' }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'fr-FR' });

    const call = createMock.mock.calls[0][0];
    const content = call.messages[0].content as string;
    expect(content).toContain('en-US');
    expect(content).toContain('fr-FR');
  });

  it('handles JSON wrapped in markdown code block', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '```json\n{"0":"Hola"}\n```' }],
    });

    const result = await provider.translate({
      texts: ['Hello'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola']);
  });

  it('throws if response content type is not text', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockResolvedValueOnce({
      content: [{ type: 'image', source: {} }],
    });

    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Unexpected response type from Anthropic');
  });

  it('throws if translation index is missing in response', async () => {
    const provider = new AnthropicProvider('test-key');
    // Returns only index 0, missing index 1
    createMock.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"0":"Hola"}' }],
    });

    await expect(
      provider.translate({
        texts: ['Hello', 'World'],
        sourceLocale: 'en-US',
        targetLocale: 'es-ES',
      })
    ).rejects.toThrow('Missing translation for index 1');
  });

  it('throws if API call fails', async () => {
    const provider = new AnthropicProvider('test-key');
    createMock.mockRejectedValueOnce(new Error('Authentication failed'));

    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Authentication failed');
  });
});
