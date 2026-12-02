#!/usr/bin/env node
import readline from 'node:readline';
import {
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  parseUntrustedSpec,
  replayTrace,
  verifyMachine,
} from '../../skeleton/src/index.ts';
import { MAX_EVIDENCE_BYTES, verdictForFile } from './evidence.ts';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const TOOLS = [
  {
    name: 'verify_machine',
    description:
      'Run deterministic BFS model checking and invariant verification on a CryptBone StateMachineSpec JSON string.',
    inputSchema: {
      type: 'object',
      properties: {
        specJson: { type: 'string', description: 'Serialized StateMachineSpec JSON' },
        maxStates: { type: 'number', description: 'Max BFS states (default 2500)' },
        maxDepth: { type: 'number', description: 'Max trace depth (default 32)' },
      },
      required: ['specJson'],
    },
  },
  {
    name: 'replay_trace',
    description: 'Replay a sequence of transition IDs from initial state and return step-by-step snapshots.',
    inputSchema: {
      type: 'object',
      properties: {
        specJson: { type: 'string' },
        transitionIds: { type: 'array', items: { type: 'string' } },
      },
      required: ['specJson', 'transitionIds'],
    },
  },
  {
    name: 'export_pbt_suite',
    description: 'Generate a runnable Vitest + fast-check property-based test file for a StateMachineSpec.',
    inputSchema: {
      type: 'object',
      properties: {
        specJson: { type: 'string' },
      },
      required: ['specJson'],
    },
  },
  {
    name: 'export_kiro_spec',
    description: 'Generate Kiro EARS requirements.md, design.md, and tasks.md from a StateMachineSpec.',
    inputSchema: {
      type: 'object',
      properties: {
        specJson: { type: 'string' },
      },
      required: ['specJson'],
    },
  },
  {
    name: 'summarize_evidence',
    description:
      'Check an exported WraithTrace machine or CryptCraft run again and return the Markdown verdict people paste into a pull request. Up to 5 MB.',
    inputSchema: {
      type: 'object',
      properties: {
        evidenceJson: { type: 'string', description: 'Serialized Machine JSON or cryptcraft.played-run JSON' },
      },
      required: ['evidenceJson'],
    },
  },
];

function send(msg: Record<string, unknown>) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function handleToolCall(name: string, args: Record<string, unknown>) {
  if (name === 'summarize_evidence') {
    const evidenceJson = String(args.evidenceJson ?? '');
    if (evidenceJson.length > MAX_EVIDENCE_BYTES) {
      return { content: [{ type: 'text', text: 'Input rejected: string exceeds the 5 MB size limit.' }], isError: true };
    }
    const { markdown, exitCode } = verdictForFile(evidenceJson);
    return { content: [{ type: 'text', text: markdown }], isError: exitCode === 3 };
  }

  const spec = parseUntrustedSpec(String(args.specJson ?? ''));

  if (name === 'verify_machine') {
    const report = verifyMachine(spec, {
      maxStates: typeof args.maxStates === 'number' ? args.maxStates : undefined,
      maxDepth: typeof args.maxDepth === 'number' ? args.maxDepth : undefined,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
      isError: false,
    };
  }

  if (name === 'replay_trace') {
    const tids = Array.isArray(args.transitionIds) ? args.transitionIds.map(String) : [];
    const trace = replayTrace(spec, tids);
    return {
      content: [{ type: 'text', text: JSON.stringify(trace, null, 2) }],
      isError: false,
    };
  }

  if (name === 'export_pbt_suite') {
    const code = generateFastCheckSuite(spec);
    return {
      content: [{ type: 'text', text: code }],
      isError: false,
    };
  }

  if (name === 'export_kiro_spec') {
    const md = generateKiroSpecMarkdown(spec);
    return {
      content: [{ type: 'text', text: JSON.stringify(md, null, 2) }],
      isError: false,
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req: JsonRpcRequest;
  try {
    req = JSON.parse(trimmed) as JsonRpcRequest;
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }

  if (req.id === undefined) {
    return;
  }

  try {
    if (req.method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'cryptbone-mcp', version: '1.0.0' },
        },
      });
      return;
    }

    if (req.method === 'tools/list') {
      send({ jsonrpc: '2.0', id: req.id, result: { tools: TOOLS } });
      return;
    }

    if (req.method === 'tools/call') {
      const params = req.params ?? {};
      const result = handleToolCall(
        String(params.name ?? ''),
        (params.arguments as Record<string, unknown>) ?? {}
      );
      send({ jsonrpc: '2.0', id: req.id, result });
      return;
    }

    if (req.method === 'ping') {
      send({ jsonrpc: '2.0', id: req.id, result: {} });
      return;
    }

    send({
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    });
  } catch (err) {
    send({
      jsonrpc: '2.0',
      id: req.id,
      result: {
        content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        isError: true,
      },
    });
  }
});
