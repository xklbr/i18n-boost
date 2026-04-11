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
  throw new Error('Could not extract JSON from OpenAI response');
}

export class OpenAIProvider implements TranslationProvider {
  readonly name = 'openai';
  private readonly apiKey: string;
  private readonly model: string;
  private readonly baseUrl: string | undefined;
  private client: import('openai').OpenAI | undefined;

  constructor(apiKey: string, model = 'gpt-4o-mini', baseUrl?: string) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl;
  }

  private async getClient(): Promise<import('openai').OpenAI> {
    if (!this.client) {
      const { OpenAI } = await import('openai');
      this.client = new OpenAI({
        apiKey: this.apiKey,
        ...(this.baseUrl ? { baseURL: this.baseUrl } : {}),
      });
    }
    return this.client;
  }

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    const client = await this.getClient();

    const inputObj: Record<string, string> = {};
    request.texts.forEach((text, i) => { inputObj[String(i)] = text; });

    const prompt = buildPrompt(request.sourceLocale, request.targetLocale, inputObj);

    const response = await client.chat.completions.create({
      model: this.model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 4096,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('Empty response from OpenAI-compatible API');
    }

    const json = extractJson(content);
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
