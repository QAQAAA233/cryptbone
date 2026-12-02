// Starts the MCP server exactly as .kiro/settings/mcp.json does and compares its answers with the kernel.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WRAITHTRACE_PRESETS } from '../app-1-wraithtrace/src/presets.ts';
import { serializeSpec, verifyMachine } from '../skeleton/src/index.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const config = JSON.parse(readFileSync(root + '.kiro/settings/mcp.json', 'utf8'));
const { command, args } = config.mcpServers.cryptbone;

const cases = [['idempotent-checkout', false], ['clean-tcp-handshake', true]].map(([id, sound]) => {
  const preset = WRAITHTRACE_PRESETS.find(({ spec }) => spec.id === id);
  assert(preset, `no shipped scenario called ${id}`);
  return { spec: preset.spec, sound };
});
const call = (id, name, args_) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args_ } });
const messages = [
  { jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'mcp-smoke', version: '1' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  ...cases.map(({ spec }, i) => call(2 + i, 'verify_machine', { specJson: serializeSpec(spec) })),
  ...cases.map(({ spec }, i) => call(2 + cases.length + i, 'summarize_evidence', { evidenceJson: serializeSpec(spec) })),
];

const child = spawnSync(command, args, {
  cwd: root, encoding: 'utf8', timeout: 10_000,
  input: messages.map((m) => JSON.stringify(m)).join('\n') + '\n',
});
assert.equal(child.status, 0, child.stderr || String(child.error));
const replies = new Map(child.stdout.trim().split('\n').map((line) => JSON.parse(line)).map((r) => [r.id, r.result]));

console.log(`tools: ${replies.get(1).tools.map((t) => t.name).join(', ')}`);
cases.forEach(({ spec, sound }, i) => {
  const { durationMs: _a, ...served } = JSON.parse(replies.get(2 + i).content[0].text);
  const { durationMs: _b, ...direct } = JSON.parse(JSON.stringify(verifyMachine(spec)));
  assert.deepEqual(served, direct, `${spec.id}: the server and the kernel disagree`);
  assert.equal(served.isSound, sound);
  const verdict = replies.get(2 + cases.length + i);
  assert.equal(verdict.isError, false);
  console.log(`${spec.name}: ${verdict.content[0].text.split('\n')[0].replaceAll('*', '')}`);
});
