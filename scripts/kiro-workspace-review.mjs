import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toolName = 'verify_machine';
const server = Object.freeze({
  command: process.execPath,
  args: [fileURLToPath(new URL('../mcp-server/src/index.ts', import.meta.url))],
  disabled: false,
  autoApprove: [],
});

// Only the saved entry for this project is inspected; commands from the file are never executed.
function checkSavedWorkspace() {
  const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
  if (realpathSync(process.cwd()) !== root) {
    throw Error('First open the intended CryptBone root and run --check-config from its terminal.');
  }
  const folders = [path.join(root, '.kiro'), path.join(root, '.kiro', 'settings')];
  const file = path.join(folders[1], 'mcp.json');
  let config;
  try {
    if (folders.some((folder) => !lstatSync(folder).isDirectory())) throw Error();
    const info = lstatSync(file);
    if (!info.isFile() || info.size > 256 * 1024) throw Error();
    config = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    throw Error('Cannot read the local workspace .kiro/settings/mcp.json. Use the workspace config editor, not user settings.');
  }
  const saved = config?.mcpServers?.['cryptbone-local'];
  if (!saved || Object.keys(saved).sort().join(',') !== 'args,autoApprove,command,disabled'
    || saved.disabled !== false || !Array.isArray(saved.autoApprove) || saved.autoApprove.length !== 0
    || !Array.isArray(saved.args) || saved.args.length !== 1
    || typeof saved.args[0] !== 'string' || !path.isAbsolute(saved.args[0])
    || typeof saved.command !== 'string' || !path.isAbsolute(saved.command)) {
    throw Error('Saved cryptbone-local entry differs from the reviewed config; use --config to compare without overwriting it.');
  }
  let pathsMatch = false;
  try {
    pathsMatch = realpathSync(saved.command) === realpathSync(server.command)
      && realpathSync(saved.args[0]) === realpathSync(server.args[0]);
  } catch { /* a moved/deleted checkout or interpreter cannot pass */ }
  if (!pathsMatch) {
    throw Error('Saved cryptbone-local entry points to another checkout or Node install. Use --config in this root and review the entry.');
  }
}

async function main(args) {
  if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Use Node.js 24 LTS or newer.');
  if (args.length !== 1 || !['--config', '--check', '--check-config'].includes(args[0])) {
    throw Error('Usage: node scripts/kiro-workspace-review.mjs --config | --check | --check-config');
  }
  const verifiedWorkspaceConfig = args[0] === '--check-config';
  if (verifiedWorkspaceConfig) checkSavedWorkspace();
  if (args[0] === '--config') {
    console.log(JSON.stringify({ mcpServers: { 'cryptbone-local': server } }, null, 2));
    return;
  }

  const { SPECTERFLOW_PRESETS } = await import('../app-1-specterflow/src/presets.ts');
  const { verifyMachine } = await import('../skeleton/src/index.ts');
  const cases = [
    ['Verified Connection Lifecycle', true, 0],
    ['Idempotent Checkout Retry', false, 1],
  ];
  const request = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
  const specs = cases.map(([name]) => SPECTERFLOW_PRESETS.find((entry) => entry.spec.name === name).spec);
  const messages = [
    request(1, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'cryptbone-local-review', version: '1' } }),
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    request(2, 'tools/list'),
    ...specs.map((spec, i) => request(i + 3, 'tools/call', {
      name: toolName, arguments: { specJson: JSON.stringify(spec) },
    })),
  ];
  const child = spawnSync(server.command, server.args, {
    input: messages.map((value) => JSON.stringify(value)).join('\n') + '\n',
    encoding: 'utf8', timeout: 5000, maxBuffer: 1048576, shell: false, windowsHide: true,
  });
  if (child.error || child.status !== 0) throw Error('Local MCP process did not complete normally.');
  let rows;
  try { rows = child.stdout.trim().split(/\r?\n/).map((line) => JSON.parse(line)); } catch {
    throw Error('Local MCP process did not return a clean JSON-RPC stream.');
  }
  assert.deepEqual(rows.map(({ id, jsonrpc }) => [id, jsonrpc]), [1, 2, 3, 4].map((id) => [id, '2.0']));
  assert.equal(rows[0].result.serverInfo.name, 'cryptbone-mcp');
  assert(rows[1].result.tools.some(({ name }) => name === toolName));
  const verdicts = cases.map(([machine, isSound, violations], i) => {
    const expected = JSON.parse(JSON.stringify(verifyMachine(specs[i])));
    const received = rows[i + 2].result;
    assert.equal(received.isError, false);
    const report = JSON.parse(received.content[0].text);
    const { durationMs: directMs, ...directData } = expected;
    const { durationMs: stdioMs, ...stdioData } = report;
    assert([directMs, stdioMs].every((duration) => Number.isFinite(duration) && duration >= 0));
    assert.deepEqual(stdioData, directData, 'Direct kernel and stdio reports differ.');
    assert.equal(report.isSound, isSound);
    assert.equal(report.invariantViolations.length, violations);
    return { machine, sound: isSound, invariantViolations: violations, semanticReportMatches: true };
  });
  console.log(JSON.stringify({
    transport: 'local-node-stdio', kiroHostUsed: false,
    ...(verifiedWorkspaceConfig ? { workspaceConfigMatchesSelectedRoot: true } : {}),
    protocol: rows[0].result.protocolVersion, jsonRpcResponses: rows.length, verdicts,
  }, null, 2));
}

try { await main(process.argv.slice(2)); } catch (err) {
  console.error('CryptBone local review: ' + err.message);
  process.exitCode = 1;
}
