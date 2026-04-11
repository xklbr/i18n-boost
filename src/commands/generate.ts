import pc from 'picocolors';
import { loadConfig } from '../config/loader.js';
import { scanSourceFiles } from '../core/scanner.js';
import { generate } from '../core/generator.js';
import { createProvider } from '../providers/index.js';
import { runTransform } from '../core/transformers/runner.js';

export interface RunGenerateOptions {
  dryRun?: boolean;
  translate?: boolean;  // when false, use NoneProvider regardless of config
  transform?: boolean;  // when true, apply transformer strategy to source files
  cwd?: string;
}

export async function runGenerate(options: RunGenerateOptions): Promise<void> {
  const cwd = options.cwd ?? process.cwd();
  const dryRun = options.dryRun ?? false;

  try {
    const config = await loadConfig(cwd);

    const scannedEntries = await scanSourceFiles({
      include: config.include,
      exclude: config.exclude,
      cwd,
    });

    console.log(pc.cyan(`Found ${scannedEntries.length} keys`));

    const providerConfig = options.translate === false
      ? { name: 'none' as const }
      : config.provider;
    const provider = await createProvider(providerConfig);

    const result = await generate({
      config,
      scannedEntries,
      provider,
      dryRun,
      cwd,
    });

    console.log(`Added: ${result.added.length} keys`);
    console.log(`Updated: ${result.updated.length} keys`);
    console.log(`Removed: ${result.removed.length} keys`);
    console.log(`Skipped: ${result.skipped.length} keys (unchanged)`);

    if (result.dryRun) {
      console.log('Dry run — no files written');
    } else {
      console.log(`Wrote locales: ${result.localesWritten.join(', ')}`);
    }

    const shouldTransform = options.transform || config.transform.enabled;
    if (shouldTransform) {
      const filePaths = scannedEntries.map((e) => e.filePath);
      const transformResult = await runTransform({ config, filePaths, cwd });
      console.log(`Transform: ${transformResult.filesChanged} files changed, ${transformResult.totalReplacements} replacements`);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${message}`);
    process.exit(1);
  }
}
