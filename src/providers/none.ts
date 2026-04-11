import type { TranslationProvider, TranslationRequest, TranslationResult } from './types.js';

export class NoneProvider implements TranslationProvider {
  readonly name = 'none';

  async translate(request: TranslationRequest): Promise<TranslationResult> {
    return { translations: [...request.texts] };
  }
}
