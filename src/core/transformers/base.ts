import type { TransformContext, TransformResult, TransformStrategy } from './types.js';

// Returns a fresh regex on each call to avoid shared lastIndex state.
// Group 1: protected region (line/block comment or any string literal) — returned unchanged.
// Group 2: tt() key in single quotes.
// Group 3: tt() key in double quotes.
// Group 4: tt() key in backticks.
function makeTransformRe(): RegExp {
  // prettier-ignore
  return /(\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\btt\s*\(\s*'((?:[^'\\]|\\.)*?)'\s*(?:,\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`))?\s*\)|\btt\s*\(\s*"((?:[^"\\]|\\.)*?)"\s*(?:,\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`))?\s*\)|\btt\s*\(\s*`((?:[^`\\]|\\.)*?)`\s*(?:,\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`))?\s*\)/g;
}

function makeTtImportRe(): RegExp {
  return /^import\s*\{([^}]*)\}\s*from\s*(['"])(i18n-boost(?:\/tt)?)\2\s*;?[ \t]*(\r?\n)?/gm;
}

export abstract class BaseStrategy implements TransformStrategy {
  /** Import line to prepend when target import is absent. */
  protected abstract importLine(ctx: TransformContext, nl: string): string;
  /** Returns true if target import is already present (prevents duplicates). */
  protected abstract importPresent(source: string): boolean;

  async transformFile(source: string, ctx: TransformContext): Promise<TransformResult> {
    const fn = ctx.config.transform.functionName;
    const nl = source.includes('\r\n') ? '\r\n' : '\n';
    let replacements = 0;

    // Step 1: replace tt() calls, leaving protected regions untouched
    const afterTt = source.replace(makeTransformRe(), (_m, skip, sqKey, dqKey, bqKey) => {
      if (skip !== undefined) return _m;
      replacements++;
      if (sqKey !== undefined) return `${fn}('${sqKey}')`;
      if (dqKey !== undefined) return `${fn}("${dqKey}")`;
      return fn + '(`' + (bqKey as string) + '`)';
    });

    if (replacements === 0) {
      return { source, changed: false, replacements: 0 };
    }

    // Step 2: remove tt import (whole line if tt is sole specifier, else strip tt from list)
    const afterImport = afterTt.replace(
      makeTtImportRe(),
      (_m, specifiers: string, quote: string, pkg: string, lineNl: string = '') => {
        const kept = specifiers
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s !== '' && s !== 'tt');
        if (kept.length === 0) return '';
        return `import { ${kept.join(', ')} } from ${quote}${pkg}${quote};${lineNl}`;
      },
    );

    // Step 3: prepend target import if not already present
    const result = this.importPresent(afterImport)
      ? afterImport
      : this.importLine(ctx, nl) + afterImport;

    return { source: result, changed: true, replacements };
  }
}
