import { BaseStrategy } from './base.js';
import type { TransformContext } from './types.js';

export class NextIntlClientStrategy extends BaseStrategy {
  protected importPresent(source: string): boolean {
    return /from\s*['"]next-intl['"]/.test(source);
  }

  protected importLine(_ctx: TransformContext, nl: string): string {
    return `import { useTranslations } from 'next-intl';${nl}`;
  }
}
