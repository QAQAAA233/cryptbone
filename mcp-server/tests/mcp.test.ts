import path from 'node:path';
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { SPECTERFLOW_PRESETS } from '../../app-1-specterflow/src/presets';

function callMcpSequence(messages: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const serverPath = path.resolve(import.meta.dirname, '../src/index.ts');
    const child = spawn(process.execPath, ['--experimental-strip-types', serverPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const responses: Record<string, unknown>[] = [];
    let buf = '';
    let errBuf = '';

    child.stderr.on('data', (chunk) => {
      errBuf += chunk.toString();
    });

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        responses.push(JSON.parse(line));
        if (responses.length >= messages.length) {
          child.kill();
          resolve(responses);
        }
      }
    });

    child.on('error', reject);
    setTimeout(() => {
      child.kill();
      reject(
        new Error(
          `MCP timeout; got ${responses.length}/${messages.length} responses. stderr: ${errBuf}`
        )
      );
    }, 5000);

    for (const msg of messages) {
      child.stdin.write(JSON.stringify(msg) + '\n');
    }
  });
}

describe('@cryptbone/mcp Stdio Server', () => {
  it('initializes, lists tools, and verifies a haunted preset via JSON-RPC', async () => {
    const specJson = JSON.stringify(SPECTERFLOW_PRESETS[0].spec);
    const replies = await callMcpSequence([
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'verify_machine', arguments: { specJson } },
      },
    ]);

    expect((replies[0].result as { serverInfo: { name: string } }).serverInfo.name).toBe(
      'cryptbone-mcp'
    );
    const tools = (replies[1].result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((t) => t.name)).toContain('verify_machine');

    const verifyText = (
      replies[2].result as { content: Array<{ text: string }> }
    ).content[0].text;
    const report = JSON.parse(verifyText);
    expect(report.isSound).toBe(false);
    expect(report.invariantViolations.length).toBeGreaterThan(0);
  });
});
