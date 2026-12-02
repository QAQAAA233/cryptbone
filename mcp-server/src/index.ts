#!/usr/bin/env node
import readline from 'node:readline';
import {
  deserializeSpec,
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  replayTrace,
  verifyMachine,
  formatVerdict,
  detectFormat,
} from '../../skeleton/src/index.ts';
import { buildMachineJsonFacts } from '../../app-1-wraithtrace/src/verdict-adapter.ts';
import { buildPlayedRunFacts } from '../../app-2-cryptcraft/src/verdict-adapter.ts';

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
    description: 'Generate a verdict Markdown summary for a Machine JSON or Played Run artefact.',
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
  const specJson = String(args.specJson ?? '');
  const spec = deserializeSpec(specJson);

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

  if (name === 'summarize_evidence') {
    const evidenceJson = String(args.evidenceJson ?? '');
    if (evidenceJson.length > 5_242_880) {
      return {
        content: [{ type: 'text', text: 'Input rejected: evidence JSON is larger than 5 MB.' }],
        isError: true,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(evidenceJson);
    } catch {
      return {
        content: [{ type: 'text', text: 'Input rejected: not valid JSON.' }],
        isError: true,
      };
    }

    const format = detectFormat(parsed);
    let facts;
    try {
      if (format === 'played-run') {
        facts = buildPlayedRunFacts(evidenceJson);
      } else {
        facts = buildMachineJsonFacts(evidenceJson);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: 'text', text: `Input rejected: ${message}` }],
        isError: true,
      };
    }

    const verdict = formatVerdict(facts);
    return {
      content: [{ type: 'text', text: verdict.markdown }],
      isError: verdict.exitCode === 3,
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
