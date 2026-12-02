import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatVerdict, serializeSpec } from '../../skeleton/src/index.ts';
import { WRAITHTRACE_PRESETS } from '../../app-1-wraithtrace/src/presets.ts';
import { buildMachineJsonFacts } from '../../app-1-wraithtrace/src/verdict-adapter.ts';
import { verdictForFile } from '../src/evidence.ts';

const root = path.resolve(import.meta.dirname, '../..');
const dir = mkdtempSync(path.join(tmpdir(), 'cryptbone-verdict-'));
const save = (name: string, content: string) => {
  const file = path.join(dir, name);
  writeFileSync(file, content);
  return file;
};
const cli = (...args: string[]) =>
  spawnSync(process.execPath, ['scripts/verdict.mjs', ...args], { cwd: root, encoding: 'utf8' });

const haunted = serializeSpec(WRAITHTRACE_PRESETS[0].spec);
const clean = serializeSpec(WRAITHTRACE_PRESETS[4].spec);

describe('scripts/verdict.mjs', () => {
  it('prints the bytes the app and the MCP tool produce for the same file', () => {
    const options = { maxDepth: 8, fileName: 'checkout.json' };
    const app = formatVerdict(buildMachineJsonFacts(haunted, options)).markdown;
    const run = cli(save('checkout.json', haunted), '--depth', '8');
    expect(run.stdout).toBe(app);
    expect(verdictForFile(haunted, options).markdown).toBe(app);
    expect(run.status).toBe(1);
  });

  it('passes a clean machine, and a file with a byte order mark', () => {
    expect(cli(save('clean.json', '﻿' + clean)).status).toBe(0);
  });

  it('returns 2 when the search stopped early', () => {
    expect(cli(save('short.json', clean), '--depth', '0')).toMatchObject({ status: 2, stderr: '' });
  });

  it('writes to --out and keeps stdout empty', () => {
    const out = path.join(dir, 'verdict.md');
    const run = cli(save('out.json', clean), '--out', out);
    expect(run).toMatchObject({ status: 0, stdout: '' });
    expect(readFileSync(out, 'utf8')).toMatch(/^\*\*VERIFIED\*\*\n/);
  });

  it.each([
    ['no file', [], 'Usage:'],
    ['an unknown flag', ['x.json', '--force'], 'Usage:'],
    ['a depth that is not offered', ['x.json', '--depth', '7'], '--depth 7 is not one of'],
    ['a file that is not there', [path.join(dir, 'missing.json')], 'Cannot read missing.json: ENOENT.'],
    ['text that is not JSON', [save('bad.json', '{')], 'Input rejected: not valid JSON.'],
    ['JSON that is neither export', [save('other.json', '{"a":1}')], 'Input rejected: unrecognised format.'],
    ['a file over 5 MB', [save('large.json', ' '.repeat(5 * 1024 * 1024 + 1))], 'file exceeds the 5 MB size limit.'],
    ['an output path that cannot be written', [save('ok.json', clean), '--out', path.join(dir, 'no', 'such', 'x.md')], 'Cannot write x.md: ENOENT.'],
  ])('exits 3 with nothing on stdout for %s', (_, args, message) => {
    const run = cli(...args);
    expect(run).toMatchObject({ status: 3, stdout: '' });
    expect(run.stderr).toContain(message);
    expect(run.stderr).not.toContain(dir);
    expect(existsSync(path.join(dir, 'no'))).toBe(false);
  });
});
