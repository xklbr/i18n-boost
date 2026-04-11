/**
 * scanner.ts
 * Regex-based scanner for tt() calls in TypeScript/JavaScript source files.
 */

import fs from 'node:fs/promises';
import fg from 'fast-glob';
import pc from 'picocolors';
import { camelCaseToSentence } from './key-utils.js';

export interface ScannedEntry {
  key: string;
  defaultText: string | undefined;
  generatedText: string;
  filePath: string;
  line: number;
  column: number;
}

export interface ScanOptions {
  include: string[];
  exclude: string[];
  cwd: string;
}

/**
 * Build the tt() regex. Created fresh per call to avoid shared lastIndex state
 * on the /g flag (which would be a hazard if scanning were ever parallelised).
 *
 * Groups:
 *   1 = quote char for key
 *   2 = key value
 *   3 = quote char for defaultText (optional)
 *   4 = defaultText value (optional)
 */
function buildTtRegex(): RegExp {
  return /\btt\(\s*(['"`])((?:(?!\1)[^\\]|\\.)*)?\1(?:\s*,\s*(['"`])((?:(?!\3)[^\\]|\\.)*)\3)?\s*\)/g;
}

/**
 * Strip line comments (// ...) and block comments (/* ... *\/) from source,
 * replacing comment content with spaces to preserve character positions.
 */
function stripComments(source: string): string {
  let result = '';
  let i = 0;

  while (i < source.length) {
    // Check for string literals — skip them so we don't accidentally strip
    // comment-like sequences inside strings.
    if (source[i] === '"' || source[i] === "'" || source[i] === '`') {
      const quote = source[i];
      result += source[i];
      i++;
      while (i < source.length) {
        if (source[i] === '\\') {
          // Escape sequence — copy both chars verbatim
          result += source[i];
          i++;
          if (i < source.length) {
            result += source[i];
            i++;
          }
        } else if (source[i] === quote) {
          result += source[i];
          i++;
          break;
        } else {
          result += source[i];
          i++;
        }
      }
      continue;
    }

    // Check for line comment
    if (source[i] === '/' && source[i + 1] === '/') {
      result += '  '; // replace `//` with two spaces
      i += 2;
      while (i < source.length && source[i] !== '\n') {
        result += ' '; // replace each comment char with space
        i++;
      }
      continue;
    }

    // Check for block comment
    if (source[i] === '/' && source[i + 1] === '*') {
      result += '  '; // replace `/*` with two spaces
      i += 2;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') {
          result += '  '; // replace `*/` with two spaces
          i += 2;
          break;
        }
        // Preserve newlines to keep line numbers accurate; replace other chars
        if (source[i] === '\n') {
          result += '\n';
        } else {
          result += ' ';
        }
        i++;
      }
      continue;
    }

    result += source[i];
    i++;
  }

  return result;
}

/**
 * Given a string index in the stripped source and the lines array,
 * return the 1-based { line, column }.
 */
function indexToLineCol(
  lines: string[],
  matchIndex: number,
): { line: number; column: number } {
  let charCount = 0;
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    if (charCount + lines[lineIdx].length >= matchIndex) {
      return {
        line: lineIdx + 1,
        column: matchIndex - charCount + 1,
      };
    }
    charCount += lines[lineIdx].length + 1; // +1 for newline
  }
  // Fallback: last line
  return { line: lines.length, column: 1 };
}

/**
 * Compute generatedText from key and optional defaultText.
 */
function computeGeneratedText(key: string, defaultText: string | undefined): string {
  if (defaultText !== undefined) {
    return defaultText;
  }
  const lastSegment = key.includes('.') ? key.split('.').pop()! : key;
  return camelCaseToSentence(lastSegment);
}

/**
 * Scan a single file for tt() calls. Returns array of ScannedEntry.
 */
async function scanFile(filePath: string): Promise<ScannedEntry[]> {
  const raw = await fs.readFile(filePath, 'utf-8');
  const stripped = stripComments(raw);
  const lines = stripped.split('\n');

  const entries: ScannedEntry[] = [];
  const ttRegex = buildTtRegex();
  let match: RegExpExecArray | null;

  while ((match = ttRegex.exec(stripped)) !== null) {
    const key = match[2];
    if (!key || key.includes('${')) continue; // empty or dynamic template key — skip

    const defaultText: string | undefined =
      match[3] !== undefined ? match[4] : undefined;
    const generatedText = computeGeneratedText(key, defaultText);
    const matchIndex = match.index;
    const { line, column } = indexToLineCol(lines, matchIndex);

    entries.push({
      key,
      defaultText,
      generatedText,
      filePath,
      line,
      column,
    });
  }

  return entries;
}

/**
 * Scan all source files matching the given options for tt() calls.
 * Returns deduplicated ScannedEntry[]. First occurrence wins on duplicates;
 * emits a warning when the same key has different generatedText.
 */
export async function scanSourceFiles(options: ScanOptions): Promise<ScannedEntry[]> {
  const files = await fg(options.include, {
    ignore: options.exclude,
    cwd: options.cwd,
    absolute: true,
  });

  const seen = new Map<string, ScannedEntry>();

  for (const filePath of files) {
    const entries = await scanFile(filePath);
    for (const entry of entries) {
      if (seen.has(entry.key)) {
        const existing = seen.get(entry.key)!;
        if (existing.generatedText !== entry.generatedText) {
          console.warn(
            pc.yellow(
              `Warning: duplicate key "${entry.key}" with different text. Using first occurrence.`,
            ),
          );
        }
        // First occurrence wins — skip this one
        continue;
      }
      seen.set(entry.key, entry);
    }
  }

  return Array.from(seen.values());
}
