import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { OpenAIProvider } from '../../src/providers/openai.js';

vi.mock('openai', () => {
  const create = vi.fn().mockResolvedValue({
    choices: [{ message: { content: '{"0":"Hola","1":"Mundo"}' } }],
  });
  return {
    OpenAI: vi.fn().mockImplementation(() => ({
      chat: { completions: { create } },
    })),
  };
});

describe('OpenAIProvider', () => {
  let createMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    const mod = await import('openai');
    // @ts-expect-error mock
    const instance = new mod.OpenAI();
    createMock = instance.chat.completions.create;
    createMock.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('has name "openai"', () => {
    const provider = new OpenAIProvider('test-key');
    expect(provider.name).toBe('openai');
  });

  it('uses default model gpt-4o-mini', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"0":"Hola"}' } }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const call = createMock.mock.calls[0][0];
    expect(call.model).toBe('gpt-4o-mini');
  });

  it('uses custom model when provided', async () => {
    const provider = new OpenAIProvider('test-key', 'gpt-4o');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"0":"Hola"}' } }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const call = createMock.mock.calls[0][0];
    expect(call.model).toBe('gpt-4o');
  });

  it('passes baseURL to OpenAI client when provided', async () => {
    const mod = await import('openai');
    const OpenAIConstructor = mod.OpenAI as unknown as ReturnType<typeof vi.fn>;

    const provider = new OpenAIProvider('test-key', 'gpt-4o', 'https://api.deepseek.com');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"0":"Hola"}' } }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' });

    const constructorCall = OpenAIConstructor.mock.calls.at(-1)[0];
    expect(constructorCall.baseURL).toBe('https://api.deepseek.com');
  });

  it('sends texts to OpenAI and returns translated strings', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"0":"Hola","1":"Mundo"}' } }],
    });

    const result = await provider.translate({
      texts: ['Hello', 'World'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola', 'Mundo']);
  });

  it('preserves order of translations', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"2":"Tercero","0":"Primero","1":"Segundo"}' } }],
    });

    const result = await provider.translate({
      texts: ['First', 'Second', 'Third'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Primero', 'Segundo', 'Tercero']);
  });

  it('includes source and target locale in prompt', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"0":"Bonjour"}' } }],
    });

    await provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'fr-FR' });

    const call = createMock.mock.calls[0][0];
    const msgContent = call.messages[0].content as string;
    expect(msgContent).toContain('en-US');
    expect(msgContent).toContain('fr-FR');
  });

  it('handles JSON wrapped in markdown code block', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '```json\n{"0":"Hola"}\n```' } }],
    });

    const result = await provider.translate({
      texts: ['Hello'],
      sourceLocale: 'en-US',
      targetLocale: 'es-ES',
    });

    expect(result.translations).toEqual(['Hola']);
  });

  it('throws on empty response from API', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: null } }],
    });

    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Empty response from OpenAI-compatible API');
  });

  it('throws if translation index is missing in response', async () => {
    const provider = new OpenAIProvider('test-key');
    createMock.mockResolvedValueOnce({
      choices: [{ message: { content: '{"0":"Hola"}' } }],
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
    const provider = new OpenAIProvider('test-key');
    createMock.mockRejectedValueOnce(new Error('Unauthorized'));

    await expect(
      provider.translate({ texts: ['Hello'], sourceLocale: 'en-US', targetLocale: 'es-ES' })
    ).rejects.toThrow('Unauthorized');
  });
});
