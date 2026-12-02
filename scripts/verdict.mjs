#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const { buildMachineJsonFacts } = await import('../app-1-wraithtrace/src/verdict-adapter.ts');
const { buildPlayedRunFacts } = await import('../app-2-cryptcraft/src/verdict-adapter.ts');
const { formatVerdict, detectFormat } = await import('../skeleton/src/verdict.ts');

const DEPTH_CHOICES = [0, 2, 8, 32, 64];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

function printUsage() {
  console.error('Usage: node scripts/verdict.mjs <file> [--depth 0|2|8|32|64] [--out <path>]');
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 0) {
    console.error('Error: missing file argument');
    printUsage();
    return null;
  }

  const file = args[0];
  let depth = 32;
  let out = null;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--depth' && i + 1 < args.length) {
      const val = parseInt(args[i + 1], 10);
      if (!DEPTH_CHOICES.includes(val)) {
        console.error(`Error: --depth must be one of ${DEPTH_CHOICES.join(', ')}`);
        printUsage();
        return null;
      }
      depth = val;
      i++;
    } else if (args[i] === '--out' && i + 1 < args.length) {
      out = args[i + 1];
      i++;
    }
  }

  return { file, depth, out };
}

async function main() {
  const parsed = parseArgs(process.argv);
  if (!parsed) {
    process.exitCode = 3;
    return;
  }

  const { file, depth, out } = parsed;

  // Check file exists and size
  let raw;
  try {
    const stat = fs.statSync(file);
    if (stat.size > MAX_FILE_SIZE) {
      console.error('Error: file is larger than 5 MB');
      process.exitCode = 3;
      return;
    }
    raw = fs.readFileSync(file, 'utf-8');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error reading file: ${message}`);
    process.exitCode = 3;
    return;
  }

  // Parse JSON
  let parsed_json;
  try {
    parsed_json = JSON.parse(raw);
  } catch (err) {
    console.error('Error: not valid JSON');
    process.exitCode = 3;
    return;
  }

  // Detect format and call appropriate adapter
  const format = detectFormat(parsed_json);
  let facts;
  try {
    if (format === 'played-run') {
      facts = buildPlayedRunFacts(raw, { maxDepth: depth, fileName: path.basename(file) });
    } else {
      facts = buildMachineJsonFacts(raw, { maxDepth: depth, fileName: path.basename(file) });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${message}`);
    process.exitCode = 3;
    return;
  }

  // Format verdict
  const verdict = formatVerdict(facts);

  // Write output
  if (out) {
    try {
      fs.writeFileSync(out, verdict.markdown);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Error writing to ${out}: ${message}`);
      process.exitCode = 1;
      return;
    }
  } else if (verdict.exitCode !== 3) {
    process.stdout.write(verdict.markdown);
  }

  process.exitCode = verdict.exitCode;
}

main().catch((err) => {
  console.error(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 3;
});
