import { BaseStrategy } from './base.js';
import type { TransformContext } from './types.js';

export class ReactI18nextStrategy extends BaseStrategy {
  protected importPresent(source: string): boolean {
    return /from\s*['"]react-i18next['"]/.test(source);
  }

  protected importLine(_ctx: TransformContext, nl: string): string {
    return `import { useTranslation } from 'react-i18next';${nl}`;
  }
}
