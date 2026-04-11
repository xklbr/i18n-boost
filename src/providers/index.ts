import type { ProviderConfig } from '../config/types.js';
import type { TranslationProvider } from './types.js';

export { NoneProvider } from './none.js';
export { BackendProvider } from './backend.js';
export { AnthropicProvider } from './anthropic.js';
export { OpenAIProvider } from './openai.js';
export { DeepLProvider } from './deepl.js';
export { LibreTranslateProvider } from './libre-translate.js';
export type { TranslationProvider, TranslationRequest, TranslationResult } from './types.js';

function resolveApiKey(): string {
  const value = process.env['I18NBOOST_KEY'];
  if (!value) {
    const lines = [
      `Missing environment variable: I18NBOOST_KEY`,
      ``,
      `  Set it before running generate:`,
      `    export I18NBOOST_KEY=<your-api-key>`,
      `    npx i18n-boost generate --translate`,
      ``,
      `  Run \`i18n-boost --help\` to see all available providers.`,
    ];
    throw new Error(lines.join('\n'));
  }
  return value;
}

export async function createProvider(config: ProviderConfig): Promise<TranslationProvider> {
  switch (config.name) {
    case 'none': {
      const { NoneProvider } = await import('./none.js');
      return new NoneProvider();
    }
    case 'backend': {
      const { BackendProvider } = await import('./backend.js');
      return new BackendProvider(config);
    }
    case 'anthropic': {
      const apiKey = resolveApiKey();
      const { AnthropicProvider } = await import('./anthropic.js');
      return new AnthropicProvider(apiKey, config.model);
    }
    case 'openai': {
      const apiKey = resolveApiKey();
      const { OpenAIProvider } = await import('./openai.js');
      return new OpenAIProvider(apiKey, config.model, config.baseUrl);
    }
    case 'deepl': {
      const apiKey = resolveApiKey();
      const { DeepLProvider } = await import('./deepl.js');
      return new DeepLProvider(apiKey);
    }
    case 'libre-translate': {
      const apiKey = process.env['I18NBOOST_KEY'];
      const { LibreTranslateProvider } = await import('./libre-translate.js');
      return new LibreTranslateProvider(config.apiUrl, apiKey);
    }
    default:
      throw new Error(`Unknown provider: ${(config as ProviderConfig).name}`);
  }
}
