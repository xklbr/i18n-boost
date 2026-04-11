import { BaseStrategy } from './base.js';
import type { TransformContext } from './types.js';

export class NextIntlServerStrategy extends BaseStrategy {
  protected importPresent(source: string): boolean {
    return /from\s*['"]next-intl\/server['"]/.test(source);
  }

  protected importLine(_ctx: TransformContext, nl: string): string {
    return `import { getTranslations } from 'next-intl/server';${nl}`;
  }
}
