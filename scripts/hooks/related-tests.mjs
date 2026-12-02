#!/usr/bin/env node
// Hook: related-tests
// Trigger: PostFileSave on .ts/.tsx under skeleton, app-1-wraithtrace, app-2-cryptcraft, mcp-server
// Runs: vitest related --run <file>
// Exits non-zero with failing test names if any tests fail.

import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const event = JSON.parse(readFileSync(process.stdin.fd, 'utf8'));
const filePath = event.file_path;
const cwd = event.cwd;

if (!filePath) process.exit(0);

const result = spawnSync(
  'npx',
  ['vitest', 'related', '--run', filePath],
  {
    cwd,
    encoding: 'utf8',
    shell: true,
    // Inherit a reasonable env; vitest needs NODE_PATH etc.
    env: process.env,
  }
);

const stdout = result.stdout ?? '';
const stderr = result.stderr ?? '';
const combined = stdout + stderr;

if (result.status === 0) {
  process.stdout.write(combined);
  process.exit(0);
}

// Extract failing test names from vitest output.
// vitest prints "× <test name>" or "✗ <test name>" for failures.
const failLines = combined
  .split('\n')
  .filter(line => /^\s*[×✗✕xX]\s/.test(line) || /FAIL/.test(line))
  .map(line => line.trim())
  .filter(Boolean);

const failSummary = failLines.length > 0
  ? failLines.join('\n')
  : combined.slice(-2000); // fallback: last 2000 chars of output

process.stderr.write('FAILING TESTS:\n' + failSummary + '\n');
process.exit(result.status ?? 1);
