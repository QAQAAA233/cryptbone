#!/usr/bin/env node
// Turn a WraithTrace machine or a CryptCraft run into a Markdown verdict and an exit code.
// 0 passed, 1 counterexample or softlock, 2 search stopped early, 3 input rejected.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { MAX_EVIDENCE_BYTES, verdictForFile } from '../mcp-server/src/evidence.ts';
import { VERIFICATION_DEPTH_CHOICES } from '../skeleton/src/index.ts';

const USAGE = `Usage: node scripts/verdict.mjs <exported.json> [--depth ${VERIFICATION_DEPTH_CHOICES.join('|')}] [--out verdict.md]`;

function reject(message) {
  console.error(message);
  process.exit(3);
}

let cli;
try {
  cli = parseArgs({ allowPositionals: true, options: { depth: { type: 'string' }, out: { type: 'string' } } });
} catch (err) {
  reject(`${err.message}\n${USAGE}`);
}
const [file, ...extra] = cli.positionals;
if (!file || extra.length > 0) reject(USAGE);

const { depth, out } = cli.values;
const maxDepth = VERIFICATION_DEPTH_CHOICES.find((choice) => String(choice) === depth);
if (depth !== undefined && maxDepth === undefined) {
  reject(`--depth ${depth} is not one of ${VERIFICATION_DEPTH_CHOICES.join(', ')}.\n${USAGE}`);
}

const name = path.basename(file);
let raw;
try {
  if (statSync(file).size > MAX_EVIDENCE_BYTES) reject('Input rejected: file exceeds the 5 MB size limit.');
  raw = readFileSync(file, 'utf8');
} catch (err) {
  reject(`Cannot read ${name}: ${err.code ?? 'unknown error'}.`);
}

const { markdown, exitCode } = verdictForFile(raw, { maxDepth, fileName: name });
if (exitCode === 3) reject(markdown.trimEnd());
if (out === undefined) {
  process.stdout.write(markdown);
} else {
  try {
    writeFileSync(out, markdown);
  } catch (err) {
    reject(`Cannot write ${path.basename(out)}: ${err.code ?? 'unknown error'}.`);
  }
}
process.exitCode = exitCode;
