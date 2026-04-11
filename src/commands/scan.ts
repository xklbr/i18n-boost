import pc from 'picocolors';
import { loadConfig } from '../config/loader.js';
import { scanSourceFiles } from '../core/scanner.js';

export async function runScan(options: { cwd?: string }): Promise<void> {
  const cwd = options.cwd ?? process.cwd();

  try {
    const config = await loadConfig(cwd);
    const entries = await scanSourceFiles({
      include: config.include,
      exclude: config.exclude,
      cwd,
    });

    for (const entry of entries) {
      console.log(`  ${pc.cyan(entry.key)}`);
      console.log(`    Text: "${entry.generatedText}"`);
      console.log(`    File: ${pc.dim(entry.filePath + ':' + entry.line)}`);
    }

    console.log(`Found ${entries.length} translation keys`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${message}`);
    process.exit(1);
  }
}
