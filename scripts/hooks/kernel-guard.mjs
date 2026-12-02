#!/usr/bin/env node
// Hook: kernel-guard (PreToolUse on fs_write, fs_append, str_replace)
// Works out what the file would contain after the write, and refuses the write if
//   1. skeleton/package.json would have a runtime dependency, or
//   2. a file under skeleton/src would call eval or new Function.
// Exit code 2 stops the tool call and hands stderr back to Kiro.

import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const { tool_name: tool, tool_input: input, cwd } = JSON.parse(readFileSync(process.stdin.fd, 'utf8'));
if (!input?.path) process.exit(0);

const target = resolve(cwd, input.path);
const file = relative(cwd, target).replaceAll('\\', '/').toLowerCase();
const isManifest = file === 'skeleton/package.json';
if (!isManifest && !file.startsWith('skeleton/src/')) process.exit(0);

const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
const after = input.newStr !== undefined
  ? current.replace(input.oldStr ?? '', () => input.newStr)
  : tool === 'fs_append' ? current + (input.text ?? '') : input.text ?? current;

function block(reason) {
  process.stderr.write(`kernel-guard blocked this write to ${file}.\n${reason}\n`);
  process.exit(2);
}

if (isManifest) {
  let manifest;
  try {
    manifest = JSON.parse(after);
  } catch {
    block('The result would not be valid JSON, so its dependencies cannot be checked.');
  }
  const names = ['dependencies', 'optionalDependencies', 'peerDependencies']
    .flatMap((field) => Object.keys(manifest[field] ?? {}));
  if (names.length > 0) block(`The skeleton ships with no runtime dependencies. This adds: ${names.join(', ')}.`);
} else {
  const call = /\beval\s*\(|\bnew\s+Function\s*\(/.exec(after);
  if (call) block(`Guards and effects are parsed by skeleton/src/expr.ts, never executed. Found: ${call[0]}`);
}
