import type { TranslationProvider, TranslationRequest, TranslationResult } from './types.js';

function buildPrompt(sourceLocale: string, targetLocale: string, inputObj: Record<string, string>): string {
  return (
    `You are a professional translator. Translate the JSON object values from ${sourceLocale} to ${targetLocale}.\n\n` +
    `Rules:\n` +
    `1. Keep JSON keys exactly unchanged\n` +
    `2. Preserve interpolation markers exactly: {{variable}}, {variable}, {{- variable}}\n` +
    `3. Preserve ICU plural syntax exactly: {count, plural, one {# item} other {# items}}\n` +
    `4. Preserve HTML tags if present\n` +
    `5. Return ONLY the JSON object, no explanations\n\n` +
    `Input:\n${JSON.stringify(inputObj, null, 2)}`
  );
}

function extractJson(text: string): string {
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) return jsonMatch[1].trim();
  const lastBrace = text.lastIndexOf('{');
  if (lastBrace !== -1) {
    return text.slice(lastBrace);
  }
  throw new Error('Could not extract JSON from Anthropic response');
}

export class AnthropicProvider implements TranslationProvider {
  readonly name = 'anthropic';
  private readonly apiKey: string;
  private readonly model: string;
  private client: import('@anthropic-ai/sdk').Anthropic | undefined;

  constructor(apiKey: string, model = 'claude-haiku-4-5-20251001') {
    this.apiKey = apiKey;
    this.model = model;
  }

  private async getClient(): Promise<import('@anthropic-ai/sdk').Anthropic> {
    if (!this.client) {
      const { Anthropic } = await import('@anthropic-ai/sdk');
      this.client = new Anthropic({ apiKey: this.apiKey });
    }
    return this.client;
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const client = await this.getClient();

    const inputObj: Record<string, string> = {};
    request.texts.forEach((text, i) => { inputObj[String(i)] = text; });

    const prompt = buildPrompt(request.sourceLocale, request.targetLocale, inputObj);

    const message = await client.messages.create({
      model: this.model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: prompt }],
    });

    const content = message.content[0];
    if (content.type !== 'text') {
      throw new Error('Unexpected response type from Anthropic');
    }

    const json = extractJson(content.text);
    const translated = JSON.parse(json) as Record<string, string>;

    return {
      translations: request.texts.map((_, i) => {
        const value = translated[String(i)];
        if (value === undefined) {
          throw new Error(`Missing translation for index ${i}`);
        }
        return value;
      }),
    };
  }
}
