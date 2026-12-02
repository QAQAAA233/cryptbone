import { describe, expect, it, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { formatVerdict } from '../src/verdict.ts';
import { buildMachineJsonFacts } from '../../app-1-wraithtrace/src/verdict-adapter.ts';
import { WRAITHTRACE_PRESETS } from '../../app-1-wraithtrace/src/presets.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tmpDir = path.join(__dirname, '..', '..', '.test-tmp');

beforeEach(() => {
  // Clean up temp directory
  if (fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true });
  }
  fs.mkdirSync(tmpDir, { recursive: true });
});

describe('verdict.mjs CLI', () => {
  it('cross-consumer consistency: same Machine JSON string fed to adapter directly, CLI, and hypothetically to MCP produces identical markdown', () => {
    const preset = WRAITHTRACE_PRESETS[0];
    const json = JSON.stringify(preset.spec);
    const fileName = 'test.json';
    
    // Direct adapter call
    const facts = buildMachineJsonFacts(json, { maxDepth: 32, fileName });
    const verdict = formatVerdict(facts);
    const directMarkdown = verdict.markdown;

    // Write to temp file
    const testFile = path.join(tmpDir, fileName);
    fs.writeFileSync(testFile, json);

    // Run CLI
    const result = spawnSync('node', [
      path.join(__dirname, '..', '..', 'scripts', 'verdict.mjs'),
      testFile,
      '--depth', '32',
    ], { encoding: 'utf-8', cwd: path.join(__dirname, '..', '..') });

    if (result.error) {
      console.error('spawn error:', result.error);
      throw result.error;
    }
    if (result.status !== 0 && result.status !== 1) {
      console.error('stderr:', result.stderr);
      console.error('status:', result.status);
    }
    expect([0, 1]).toContain(result.status);
    expect(result.stdout).toBe(directMarkdown);
  });

  it('--depth with invalid value exits 3 and writes to stderr', () => {
    const json = JSON.stringify(WRAITHTRACE_PRESETS[0].spec);
    const testFile = path.join(tmpDir, 'test.json');
    fs.writeFileSync(testFile, json);

    const result = spawnSync('node', [
      path.join(__dirname, '..', '..', 'scripts', 'verdict.mjs'),
      testFile,
      '--depth', '999',
    ], { encoding: 'utf-8', cwd: path.join(__dirname, '..', '..') });

    expect(result.status).toBe(3);
    expect(result.stderr).toContain('depth');
  });

  it('missing file argument exits 3 and prints usage to stderr', () => {
    const result = spawnSync('node', [
      path.join(__dirname, '..', '..', 'scripts', 'verdict.mjs'),
    ], { encoding: 'utf-8', cwd: path.join(__dirname, '..', '..') });

    expect(result.status).toBe(3);
    expect(result.stderr).toContain('Usage');
  });

  it('file >5 MB exits 3 and writes the specified message to stderr', () => {
    // Create a large file (5MB + 1 byte)
    const largeJson = JSON.stringify({
      id: 'test',
      name: 'Test',
      domain: 'workflow',
      description: 'x'.repeat(5_242_881),
      initialNodeId: 'x',
      initialVars: {},
      nodes: [],
      transitions: [],
      invariants: [],
    });
    
    const testFile = path.join(tmpDir, 'large.json');
    fs.writeFileSync(testFile, largeJson);

    const result = spawnSync('node', [
      path.join(__dirname, '..', '..', 'scripts', 'verdict.mjs'),
      testFile,
    ], { encoding: 'utf-8', cwd: path.join(__dirname, '..', '..') });

    expect(result.status).toBe(3);
    expect(result.stderr).toContain('5 MB');
  });

  it('valid Machine JSON exits 0 or 1 and writes non-empty Markdown to stdout', () => {
    const preset = WRAITHTRACE_PRESETS[4]; // The clean one (verified)
    const json = JSON.stringify(preset.spec);
    const testFile = path.join(tmpDir, 'test.json');
    fs.writeFileSync(testFile, json);

    const result = spawnSync('node', [
      path.join(__dirname, '..', '..', 'scripts', 'verdict.mjs'),
      testFile,
      '--depth', '32',
    ], { encoding: 'utf-8', cwd: path.join(__dirname, '..', '..') });

    expect([0, 1]).toContain(result.status);
    expect(result.stdout.length).toBeGreaterThan(0);
    expect(result.stdout).toMatch(/\*\*[A-Z ]+\*\*/);
  });

  it('--out flag writes Markdown to the specified file and nothing to stdout', () => {
    const preset = WRAITHTRACE_PRESETS[4];
    const json = JSON.stringify(preset.spec);
    const testFile = path.join(tmpDir, 'test.json');
    const outFile = path.join(tmpDir, 'verdict.md');
    fs.writeFileSync(testFile, json);

    const result = spawnSync('node', [
      path.join(__dirname, '..', '..', 'scripts', 'verdict.mjs'),
      testFile,
      '--out', outFile,
    ], { encoding: 'utf-8', cwd: path.join(__dirname, '..', '..') });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(fs.existsSync(outFile)).toBe(true);
    const written = fs.readFileSync(outFile, 'utf-8');
    expect(written.length).toBeGreaterThan(0);
    expect(written).toMatch(/\*\*[A-Z ]+\*\*/);
  });
});
