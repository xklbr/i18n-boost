export interface I18nBoostConfig {
  type: 'backend' | 'frontend';
  sourceLocale: string;
  targetLocales: string[];
  include: string[];
  exclude: string[];
  outputDir: string;
  preset: 'i18next' | 'next-intl';
  provider: ProviderConfig;
  transform: TransformConfig;
}

export interface ProviderConfig {
  name: 'anthropic' | 'openai' | 'deepl' | 'libre-translate' | 'backend' | 'none';
  model?: string;
  baseUrl?: string;   // for openai-compatible APIs
  apiUrl?: string;    // for libre-translate
  url?: string;       // for name='backend': URL of user's backend endpoint
  secret?: string;    // for name='backend': x-i18n-secret header value
}

export interface TransformConfig {
  enabled: boolean;
  importSource: string;
  functionName: string;
}

export const DEFAULT_CONFIG: I18nBoostConfig = {
  type: 'frontend',
  sourceLocale: 'en-US',
  targetLocales: [],
  include: ['src/**/*.{ts,tsx,js,jsx}'],
  exclude: ['**/*.spec.*', '**/*.test.*', '**/*.d.ts', '**/node_modules/**', '**/.git/**'],
  outputDir: 'src/locales',
  preset: 'i18next',
  provider: { name: 'none' },
  transform: { enabled: false, importSource: 'i18next', functionName: 't' },
};
