import { existsSync } from 'node:fs';
import { join } from 'node:path';

export async function runPostinstall(options?: { cwd?: string }): Promise<void> {
  const cwd = options?.cwd ?? process.env.INIT_CWD ?? process.cwd();

  // Skip if config already exists (any supported format)
  if (
    existsSync(join(cwd, '.i18nrc.json')) ||
    existsSync(join(cwd, '.i18nrc.js')) ||
    existsSync(join(cwd, '.i18nrc.cjs'))
  ) {
    return;
  }

  // Skip if terminal not interactive (Vercel, Netlify, Docker build, pipe)
  if (!process.stdout.isTTY) {
    return;
  }

  // Reuse the same wizard from init command
  const { runInit } = await import('../commands/init.js');
  try {
    await runInit({ cwd });
  } catch {
    // Never fail the consumer's npm install
    console.log('\ni18n-boost: Setup cancelled. Run `npx i18n-boost init` when ready.\n');
  }
}

// Script entrypoint — only executes when run directly, not when imported in tests
runPostinstall().catch(() => process.exit(0));
