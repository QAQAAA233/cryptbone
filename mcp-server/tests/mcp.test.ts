import path from 'node:path';
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { WRAITHTRACE_PRESETS } from '../../app-1-wraithtrace/src/presets';
import { CRYPT_LEVELS } from '../../app-2-cryptcraft/src/levels';
import { createInitialSnapshot, stepMachine, makeRunEvidence } from '../../skeleton/src/index.ts';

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
    const specJson = JSON.stringify(WRAITHTRACE_PRESETS[0].spec);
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

  it('summarize_evidence appears in tools/list', async () => {
    const replies = await callMcpSequence([
      { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    ]);

    const tools = (replies[0].result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((t) => t.name)).toContain('summarize_evidence');
  });

  it('summarize_evidence with valid Machine JSON returns isError: false and non-empty content', async () => {
    // Use a spec that has a known result (safe)
    const evidenceJson = JSON.stringify(WRAITHTRACE_PRESETS[4].spec);
    const replies = await callMcpSequence([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'summarize_evidence', arguments: { evidenceJson } },
      },
    ]);

    const result = replies[0].result as { content: Array<{ text: string }>; isError: boolean };
    // A verified spec has exitCode 0, so isError should be false
    if (result.isError) {
      console.error('MCP error response:', result.content[0].text);
    }
    expect(result.isError).toBe(false);
    expect(result.content[0].text.length).toBeGreaterThan(0);
  });

  it('summarize_evidence with exitCode 3 input returns isError: true', async () => {
    const evidenceJson = JSON.stringify({ invalid: 'structure' });
    const replies = await callMcpSequence([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'summarize_evidence', arguments: { evidenceJson } },
      },
    ]);

    const result = replies[0].result as { isError: boolean };
    expect(result.isError).toBe(true);
  });

  it('summarize_evidence with evidenceJson >5 MB returns isError: true', async () => {
    // Create a string that's exactly >5MB
    const largeString = 'x'.repeat(5_242_881);
    const evidenceJson = JSON.stringify({
      id: 'test',
      name: 'Test',
      domain: 'workflow',
      description: largeString,
      initialNodeId: 'x',
      initialVars: {},
      nodes: [],
      transitions: [],
      invariants: [],
    });
    
    // Verify it's large enough
    if (evidenceJson.length <= 5_242_880) {
      throw new Error('Test setup error: evidenceJson is not large enough');
    }

    const replies = await callMcpSequence([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'summarize_evidence', arguments: { evidenceJson } },
      },
    ]);

    const result = replies[0].result as { content: Array<{ text: string }>; isError: boolean };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('5 MB');
  });

  it('summarize_evidence with unparseable JSON returns isError: true with specific message', async () => {
    const evidenceJson = '{ not valid json';

    const replies = await callMcpSequence([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'summarize_evidence', arguments: { evidenceJson } },
      },
    ]);

    const result = replies[0].result as { content: Array<{ text: string }>; isError: boolean };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('JSON');
  });
});
