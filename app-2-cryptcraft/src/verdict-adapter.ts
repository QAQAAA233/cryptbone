import {
  DEFAULT_VERIFICATION_DEPTH,
  diffSpecs,
  parseUntrustedSpec,
  VERIFICATION_DEPTH_CHOICES,
  verifyMachine,
  type ExecutionSnapshot,
  type StateMachineSpec,
  type VerdictFacts,
} from '@cryptbone/core';
import { CRYPT_LEVELS } from './levels.ts';
import { replayPlayedHistory } from './run-evidence.ts';

interface RunFile {
  format?: unknown;
  version?: unknown;
  model?: unknown;
  initial?: unknown;
  steps?: unknown;
  oracle?: { maxDepth?: unknown };
}

/** Replay every recorded move, then search the recorded room again. The file's own claims are not used. */
export function buildPlayedRunFacts(
  raw: string,
  options: { maxDepth?: number; fileName?: string | null } = {},
): VerdictFacts {
  try {
    const run = JSON.parse(raw) as RunFile | null;
    if (run?.format !== 'cryptcraft.played-run') throw new Error('The format field is not cryptcraft.played-run.');
    if (run.version !== 1) throw new Error('Only version 1 of cryptcraft.played-run is supported.');
    const spec = parseUntrustedSpec(JSON.stringify(run.model ?? null));
    const history = [run.initial, ...(Array.isArray(run.steps) ? run.steps : [null])] as ExecutionSnapshot[];
    const replayed = replayPlayedHistory(spec, history);
    if (!replayed) throw new Error('One or more frames do not match the recorded spec.');

    const recordedDepth = VERIFICATION_DEPTH_CHOICES.find((depth) => depth === run.oracle?.maxDepth);
    const maxDepth = options.maxDepth ?? recordedDepth ?? DEFAULT_VERIFICATION_DEPTH;
    const check = (room: StateMachineSpec) => ({ ...verifyMachine(room, { maxDepth }), maxDepth });
    const node = (id: string) => spec.nodes.find((n) => n.id === id)!;
    const report = check(spec);
    const route = report.shortestGoalTrace;
    const level = CRYPT_LEVELS.find((l) => l.spec.id === spec.id)?.spec;
    return {
      format: 'played-run',
      name: spec.name,
      fileName: options.fileName ?? null,
      stepCount: replayed.length - 1,
      finalNode: node(replayed[replayed.length - 1].nodeId),
      goalLabel: route ? node(route.frames.at(-1)?.nodeId ?? spec.initialNodeId).label : null,
      report,
      shipped: level ? { report: check(level), ...diffSpecs(level, spec) } : null,
    };
  } catch (err) {
    return { format: 'played-run', rejection: err instanceof Error ? err.message : String(err) };
  }
}
