import pc from 'picocolors';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import prompts from 'prompts';
import type { I18nBoostConfig, ProviderConfig } from '../config/types.js';
import languages from '../locales/languages.json' with { type: 'json' };

export interface RunInitOptions {
  cwd: string;
}

const DEFAULT_MODELS: Record<string, string> = {
  anthropic: 'claude-haiku-4-5-20251001',
  openai: 'gpt-4o-mini',
};

// ─── Helpers ───────────────────────────────────────────────────────────────

async function readPackageJson(cwd: string): Promise<Record<string, unknown>> {
  try {
    const raw = await readFile(path.join(cwd, 'package.json'), 'utf-8');
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function hasI18genScript(pkg: Record<string, unknown>): boolean {
  const scripts = pkg['scripts'];
  if (!scripts || typeof scripts !== 'object') return false;
  return 'i18gen' in (scripts as Record<string, unknown>);
}

// ─── Main wizard ────────────────────────────────────────────────────────────

export async function runInit(options: RunInitOptions): Promise<void> {
  const { cwd } = options;

  // Q1: project type
  const { projectType } = await prompts({
    type: 'select',
    name: 'projectType',
    message: 'Project type:',
    choices: [
      {
        title: 'Back-End   (API keys here, exposes translation endpoint)',
        value: 'backend',
      },
      {
        title: 'Front-End  (calls your backend to translate)',
        value: 'frontend',
      },
    ],
  });

  if (!projectType) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  if (projectType === 'backend') {
    await runBackendFlow(cwd);
  } else {
    await runFrontendFlow(cwd);
  }
}

// ─── Back-End flow ──────────────────────────────────────────────────────────

async function runBackendFlow(cwd: string): Promise<void> {
  // Q2: output dir
  const { outputDir } = await prompts({
    type: 'text',
    name: 'outputDir',
    message: 'Output directory:',
    initial: 'src/locales',
  });

  if (outputDir === undefined) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  // Q3: provider
  const { provider: providerName } = await prompts({
    type: 'select',
    name: 'provider',
    message: 'Choose a translation provider:',
    choices: [
      { title: 'DeepL', value: 'deepl' },
      { title: 'OpenAI-compatible API  (OpenAI, DeepSeek, Groq, Ollama…)', value: 'openai' },
      { title: 'Anthropic  (Claude)', value: 'anthropic' },
      { title: 'LibreTranslate  (self-hosted)', value: 'libre-translate' },
      { title: "I'll decide later  (run `i18n-boost --help` for guidance)", value: 'none' },
    ],
  });

  if (providerName === undefined) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  printInlineEnvHint(providerName);

  const providerConfig: ProviderConfig = { name: providerName };

  // Q4a: model (anthropic / openai)
  if (providerName === 'anthropic' || providerName === 'openai') {
    const { model } = await prompts({
      type: 'text',
      name: 'model',
      message: `Preferred model (${providerName}):`,
      initial: DEFAULT_MODELS[providerName] ?? '',
    });
    providerConfig.model = model;
  }

  // Q4b: API URL (libre-translate)
  if (providerName === 'libre-translate') {
    const { apiUrl } = await prompts({
      type: 'text',
      name: 'apiUrl',
      message: 'libre-translate API URL:',
      initial: 'http://localhost:5000',
    });
    providerConfig.apiUrl = apiUrl;
  }

  // Q5: add script?
  const pkg = await readPackageJson(cwd);
  let addScript = false;
  if (!hasI18genScript(pkg)) {
    const answer = await prompts({
      type: 'confirm',
      name: 'addScript',
      message: 'Add "i18gen": "i18n-boost generate" to package.json?',
      initial: true,
    });
    addScript = answer.addScript ?? false;
  }

  // Q6: confirm
  const { confirm } = await prompts({
    type: 'confirm',
    name: 'confirm',
    message: 'Write .i18nrc.json?',
    initial: true,
  });

  if (!confirm) {
    console.log(pc.yellow('Aborted. No files written.'));
    return;
  }

  // Write .i18nrc.json
  const config: Partial<I18nBoostConfig> & { type: string } = {
    type: 'backend',
    outputDir,
    provider: providerConfig,
  };

  const rcPath = path.join(cwd, '.i18nrc.json');
  await writeFile(rcPath, JSON.stringify(config, null, 2), 'utf-8');
  console.log(pc.green(`✓ Written ${rcPath}`));

  // Update package.json
  if (addScript) {
    const scripts = (pkg['scripts'] as Record<string, unknown>) ?? {};
    scripts['i18gen'] = 'i18n-boost generate';
    pkg['scripts'] = scripts;
    const pkgPath = path.join(cwd, 'package.json');
    await writeFile(pkgPath, JSON.stringify(pkg, null, 2), 'utf-8');
    console.log(pc.green(`✓ Added "i18gen" script to package.json`));
  }

  // Print env var hint for the chosen provider
  printEnvHint(providerName);

  // Print router snippet
  printRouterSnippet(providerName, providerConfig.model);
}

function printRouterSnippet(providerName: string, _model?: string): void {
  const opts = `{\n    provider: '${providerName}',\n    secret: process.env.I18N_SECRET,\n    localesDir: './src/locales',\n    sourceLocale: 'en-US',\n  }`;
  console.log('\n' + pc.cyan('── Express ──────────────────────────────────────────'));
  console.log(
    `  import { createI18nRouter } from 'i18n-boost/server';\n` +
    `  app.use('/api/i18n', createI18nRouter(${opts}));`,
  );
  console.log('\n' + pc.cyan('── Fastify ──────────────────────────────────────────'));
  console.log(
    `  import { createI18nPlugin } from 'i18n-boost/server';\n` +
    `  await fastify.register(createI18nPlugin(${opts}), { prefix: '/api/i18n' });`,
  );
  console.log('\n' + pc.cyan('── NestJS ───────────────────────────────────────────'));
  console.log(
    `  import { handleSync, I18nHandlerError } from 'i18n-boost/server';\n\n` +
    `  @Post('sync')\n` +
    `  async sync(@Body() body: unknown, @Headers('x-i18n-secret') secret?: string) {\n` +
    `    try {\n` +
    `      return await handleSync(body, {\n` +
    `        provider: this.provider,\n` +
    `        secret: process.env.I18N_SECRET,\n` +
    `        localesDir: './src/locales',\n` +
    `        sourceLocale: 'en-US',\n` +
    `        requestSecret: secret,\n` +
    `      });\n` +
    `    } catch (err) {\n` +
    `      if (err instanceof I18nHandlerError) throw new HttpException(err.message, err.statusCode);\n` +
    `      throw err;\n` +
    `    }\n` +
    `  }`,
  );
}

// ─── Front-End flow ─────────────────────────────────────────────────────────

async function runFrontendFlow(cwd: string): Promise<void> {
  const localeChoices = (languages as Array<{ code: string; english_name: string }>).map(
    (l) => ({ title: `${l.code}  (${l.english_name})`, value: l.code }),
  );

  // Q2: preset
  const { preset } = await prompts({
    type: 'select',
    name: 'preset',
    message: 'Preset:',
    choices: [
      { title: 'i18next', value: 'i18next' },
      { title: 'next-intl', value: 'next-intl' },
    ],
  });

  if (preset === undefined) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  // Q3: source locale
  const { sourceLocale } = await prompts({
    type: 'select',
    name: 'sourceLocale',
    message: 'Source locale:',
    choices: localeChoices,
    initial: localeChoices.findIndex((l) => l.value === 'en-US'),
  });

  if (sourceLocale === undefined) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  // Q4: target locales (multi-select)
  const { targetLocales } = await prompts({
    type: 'multiselect',
    name: 'targetLocales',
    message: 'Target locales:',
    choices: localeChoices.filter((l) => l.value !== sourceLocale),
    min: 1,
  });

  if (!targetLocales || targetLocales.length === 0) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  // Q5: output dir
  const { outputDir } = await prompts({
    type: 'text',
    name: 'outputDir',
    message: 'Output directory:',
    initial: 'src/locales',
  });

  // Q6: translation strategy
  const { strategy } = await prompts({
    type: 'select',
    name: 'strategy',
    message: 'Translation strategy:',
    choices: [
      { title: 'Via backend   (your backend translates — no API keys here)', value: 'backend' },
      { title: 'Direct        (API key in env var — for SSR / CI builds)', value: 'direct' },
    ],
  });

  if (strategy === undefined) {
    console.log(pc.yellow('Setup cancelled.'));
    return;
  }

  let providerConfig: ProviderConfig;

  if (strategy === 'backend') {
    // Q7a: backend URL
    const { backendUrl } = await prompts({
      type: 'text',
      name: 'backendUrl',
      message: 'Backend URL:',
      initial: 'http://localhost:3001/api/i18n/sync',
    });

    // Q7b: secret
    const { secret } = await prompts({
      type: 'text',
      name: 'secret',
      message: 'Secret (blank for none):',
      initial: '',
    });

    providerConfig = { name: 'backend', url: backendUrl };
    if (secret && secret.trim() !== '') {
      providerConfig.secret = secret;
    }
  } else {
    // Q7a: provider
    const { provider: providerName } = await prompts({
      type: 'select',
      name: 'provider',
      message: 'Choose a translation provider:',
      choices: [
        { title: 'DeepL', value: 'deepl' },
        { title: 'OpenAI-compatible API  (OpenAI, DeepSeek, Groq, Ollama…)', value: 'openai' },
        { title: 'Anthropic  (Claude)', value: 'anthropic' },
        { title: 'LibreTranslate  (self-hosted)', value: 'libre-translate' },
        { title: "I'll decide later  (run `i18n-boost --help` for guidance)", value: 'none' },
      ],
    });

    if (providerName === undefined) {
      console.log(pc.yellow('Setup cancelled.'));
      return;
    }

    printInlineEnvHint(providerName);

    providerConfig = { name: providerName };

    // Q7b: model (anthropic / openai)
    if (providerName === 'anthropic' || providerName === 'openai') {
      const { model } = await prompts({
        type: 'text',
        name: 'model',
        message: `Preferred model (${providerName}):`,
        initial: DEFAULT_MODELS[providerName] ?? '',
      });
      providerConfig.model = model;
    }

    // Q7c: API URL (libre-translate)
    if (providerName === 'libre-translate') {
      const { apiUrl } = await prompts({
        type: 'text',
        name: 'apiUrl',
        message: 'libre-translate API URL:',
        initial: 'http://localhost:5000',
      });
      providerConfig.apiUrl = apiUrl;
    }
  }

  // Q8: add script?
  const pkg = await readPackageJson(cwd);
  let addScript = false;
  if (!hasI18genScript(pkg)) {
    const answer = await prompts({
      type: 'confirm',
      name: 'addScript',
      message: 'Add "i18gen": "i18n-boost generate" to package.json?',
      initial: true,
    });
    addScript = answer.addScript ?? false;
  }

  // Q9: confirm
  const { confirm } = await prompts({
    type: 'confirm',
    name: 'confirm',
    message: 'Write .i18nrc.json?',
    initial: true,
  });

  if (!confirm) {
    console.log(pc.yellow('Aborted. No files written.'));
    return;
  }

  // Build config
  const config: Partial<I18nBoostConfig> & { type: string } = {
    type: 'frontend',
    preset,
    sourceLocale,
    targetLocales,
    outputDir,
    provider: providerConfig,
  };

  const rcPath = path.join(cwd, '.i18nrc.json');
  await writeFile(rcPath, JSON.stringify(config, null, 2), 'utf-8');
  console.log(pc.green(`✓ Written ${rcPath}`));

  // Update package.json
  if (addScript) {
    const scripts = (pkg['scripts'] as Record<string, unknown>) ?? {};
    scripts['i18gen'] = 'i18n-boost generate';
    pkg['scripts'] = scripts;
    const pkgPath = path.join(cwd, 'package.json');
    await writeFile(pkgPath, JSON.stringify(pkg, null, 2), 'utf-8');
    console.log(pc.green(`✓ Added "i18gen" script to package.json`));
  }

  // Print env var hint for direct providers
  if (strategy === 'direct') {
    printEnvHint(providerConfig.name);
  }

  // Print tt() snippet
  printTtSnippet();
}

const PROVIDER_LABELS: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  deepl: 'DeepL',
  'libre-translate': 'LibreTranslate',
};

function printInlineEnvHint(providerName: string): void {
  const label = PROVIDER_LABELS[providerName];
  if (!label) return;
  console.log(pc.dim(`  → Obtain an API key from ${label} and set ${pc.bold('I18NBOOST_KEY=<your-api-key>')}`));
}

function printEnvHint(providerName: string): void {
  const label = PROVIDER_LABELS[providerName];
  if (!label) return;
  console.log('\n' + pc.cyan('── Environment variable ─────────────────────────────'));
  console.log(`  Obtain an API key from ${label} and set:`);
  console.log(`    export I18NBOOST_KEY=<your-api-key>`);
  console.log(`    npx i18n-boost generate --translate`);
}

function printTtSnippet(): void {
  console.log('\n' + pc.cyan('── Usage ────────────────────────────────────────────'));
  console.log(
    `  import { tt } from 'i18n-boost/tt';\n\n` +
    `  // Mark strings for extraction and translation:\n` +
    `  const label = tt('ui.submit', 'Submit');\n` +
    `  const greeting = tt('home.hello', 'Hello, world!');`,
  );
}
