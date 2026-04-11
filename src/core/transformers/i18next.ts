import { BaseStrategy } from './base.js';
import type { TransformContext } from './types.js';

export class I18nextStrategy extends BaseStrategy {
  protected importPresent(source: string): boolean {
    return /from\s*['"]i18next['"]/.test(source);
  }

  protected importLine(ctx: TransformContext, nl: string): string {
    const fn = ctx.config.transform.functionName;
    return `import { ${fn} } from 'i18next';${nl}`;
  }
}
