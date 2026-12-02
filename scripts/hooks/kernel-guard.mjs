#!/usr/bin/env node
// Hook: kernel-guard
// Trigger: PreToolUse on write tools (fs_write, fs_append, str_replace)
// Blocks writes that would:
//   1. Add a runtime dependency to skeleton/package.json
//   2. Put eval( or new Function( in any file under skeleton/src/

import { readFileSync } from 'node:fs';
import { join, normalize } from 'node:path';

const event = JSON.parse(readFileSync(process.stdin.fd, 'utf8'));
const { tool_name, tool_input, cwd } = event;

function absPath(p) {
  if (!p) return '';
  // tool_input.path may be absolute or relative
  return normalize(
    p.startsWith('/') || /^[A-Za-z]:[/\\]/.test(p) ? p : join(cwd, p)
  );
}

const targetPath = absPath(tool_input?.path ?? '');
const skeletonSrc = normalize(join(cwd, 'skeleton', 'src'));
const skeletonPkg = normalize(join(cwd, 'skeleton', 'package.json'));

// Content being written (applies to fs_write and str_replace newStr, fs_append)
const incomingContent =
  tool_input?.text ??          // fs_write, fs_append
  tool_input?.newStr ??        // str_replace
  '';

// Rule 1: No runtime dependency added to skeleton/package.json
if (normalize(targetPath) === skeletonPkg) {
  let parsed;
  try {
    parsed = JSON.parse(incomingContent);
  } catch {
    // Can't parse — not our problem to block here
    parsed = null;
  }
  if (parsed && parsed.dependencies && Object.keys(parsed.dependencies).length > 0) {
    const names = Object.keys(parsed.dependencies).join(', ');
    process.stderr.write(
      `kernel-guard BLOCKED: skeleton/package.json must have zero runtime dependencies.\n` +
      `Attempted to add "dependencies": { ${names} }.\n` +
      `The skeleton (@cryptbone/core) is a zero-dependency kernel; all npm packages belong in devDependencies only.\n`
    );
    process.exit(2);
  }
}

// Rule 2: No eval( or new Function( in skeleton/src/**
if (targetPath.startsWith(skeletonSrc + '\\') || targetPath.startsWith(skeletonSrc + '/') || targetPath === skeletonSrc) {
  const evalMatch = /\beval\s*\(/.test(incomingContent);
  const newFnMatch = /\bnew\s+Function\s*\(/.test(incomingContent);
  if (evalMatch || newFnMatch) {
    const what = [evalMatch && 'eval(', newFnMatch && 'new Function('].filter(Boolean).join(' and ');
    process.stderr.write(
      `kernel-guard BLOCKED: ${what} is not allowed in skeleton/src/.\n` +
      `The expression DSL in skeleton/src/expr.ts uses a hand-written recursive-descent parser (no eval) by design.\n` +
      `Introducing eval or new Function would break that guarantee and bypass the zero-eval security property.\n`
    );
    process.exit(2);
  }
}

process.exit(0);
