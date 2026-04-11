import { cac } from 'cac';
import { runScan } from './commands/scan.js';
import { runGenerate } from './commands/generate.js';

const cli = cac('i18n-boost');

cli.version('0.1.0');

// ── Global help footer ────────────────────────────────────────────────────────
cli.help((sections) => {
  sections.push({
    title: 'Translation providers',
    body: [
      '  deepl            DeepL API',
      '                   Requires: I18NBOOST_KEY=<api-key>',
      '',
      '  openai           OpenAI-compatible API — works with OpenAI, DeepSeek,',
      '                   Groq, Ollama and any OpenAI-compatible endpoint',
      '                   Requires: I18NBOOST_KEY=<api-key>',
      '                   Optional: set provider.baseUrl for custom endpoints',
      '',
      '  anthropic        Anthropic Claude models',
      '                   Requires: I18NBOOST_KEY=<api-key>',
      '',
      '  libre-translate  Self-hosted open-source translation engine',
      '                   Requires: provider.apiUrl in .i18nrc.json',
      '                   Optional: I18NBOOST_KEY=<api-key> if auth is enabled',
      '',
      '  backend          Frontend delegates translation to your own backend',
      '                   (no API keys on the frontend)',
      '                   Requires: provider.url pointing to your /sync endpoint',
      '',
      '  none             No translation — only extracts and writes source locale',
    ].join('\n'),
  });

  sections.push({
    title: 'Backend project setup',
    body: [
      '  1. Run `i18n-boost init` and choose Back-End',
      '  2. Add createI18nRouter() or createI18nPlugin() to your server',
      '  3. Run `i18n-boost generate` to extract all tt() keys to src/locales/en-US.json',
      '  4. Run `i18n-boost generate --translate` to also translate to target locales',
    ].join('\n'),
  });

  sections.push({
    title: 'Frontend project setup',
    body: [
      '  1. Run `i18n-boost init` and choose Front-End',
      '  2. Choose a translation strategy:',
      '       Via backend — your backend does translation (API keys stay server-side)',
      '       Direct      — API key in env var, runs at build time or in CI/CD',
      '  3. Mark strings with tt(): const label = tt("ui.submit", "Submit")',
      '  4. Run `i18n-boost generate --translate` to extract and translate',
    ].join('\n'),
  });
});

// ── Commands ──────────────────────────────────────────────────────────────────

cli
  .command('init', 'Interactive wizard — creates .i18nrc.json for your project')
  .option('--cwd <dir>', 'Working directory', { default: process.cwd() })
  .action(async (options: { cwd: string }) => {
    const { runInit } = await import('./commands/init.js');
    await runInit({ cwd: options.cwd });
  });

cli
  .command('setup', 'Alias for `init`')
  .option('--cwd <dir>', 'Working directory', { default: process.cwd() })
  .action(async (options: { cwd: string }) => {
    const { runInit } = await import('./commands/init.js');
    await runInit({ cwd: options.cwd });
  });

cli
  .command(
    'generate',
    'Extract tt() keys, write source locale JSON, optionally translate to target locales',
  )
  .option(
    '--translate',
    'Call the configured translation provider to translate new/changed strings',
  )
  .option(
    '--no-translate',
    'Skip translation — only write the source locale JSON file (default)',
  )
  .option(
    '--dry-run',
    'Preview what would change without writing any files',
  )
  .option(
    '--transform',
    'After generating, rewrite tt() calls to your i18n library syntax (t(), useTranslation, etc.)',
  )
  .option('--cwd <dir>', 'Working directory', { default: process.cwd() })
  .action(async (options: { dryRun?: boolean; translate?: boolean; transform?: boolean; cwd: string }) => {
    await runGenerate({ dryRun: options.dryRun, translate: options.translate, transform: options.transform, cwd: options.cwd });
  });

cli
  .command(
    'scan',
    'List all tt() keys found in source files — no files written',
  )
  .option('--cwd <dir>', 'Working directory', { default: process.cwd() })
  .action(async (options: { cwd: string }) => {
    await runScan({ cwd: options.cwd });
  });

cli.parse();
