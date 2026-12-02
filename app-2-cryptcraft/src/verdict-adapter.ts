import {
  deserializeSpec,
  validateEffects,
  validateExpr,
  verifyMachine,
  diffSpecs,
  type ShippedComparison,
  type VerdictFacts,
} from '@cryptbone/core';
import { replayPlayedHistory } from './run-evidence.ts';
import { CRYPT_LEVELS } from './levels.ts';

interface PlayedRunInput {
  format?: unknown;
  version?: unknown;
  levelId?: unknown;
  model?: unknown;
  initial?: unknown;
  steps?: unknown;
  oracle?: unknown;
}

export function buildPlayedRunFacts(
  raw: string,
  options?: { maxDepth?: number; fileName?: string | null },
): VerdictFacts {
  const fileName = options?.fileName ?? null;

  // Step 1: Parse as JSON
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      format: 'unknown',
      rejection: 'not valid JSON.',
    };
  }

  // Step 2: Validate format and version
  const input = parsed as PlayedRunInput;
  if (input.format !== 'cryptcraft.played-run') {
    return {
      format: 'unknown',
      rejection: 'format field is not "cryptcraft.played-run".',
    };
  }
  if (input.version !== 1) {
    return {
      format: 'unknown',
      rejection: 'version is not 1.',
    };
  }

  // Extract model and validate
  let model: unknown;
  try {
    model = input.model;
    if (!model) throw new Error('model field missing');
    // Deserialize to validate structure
    const modelStr = typeof model === 'string' ? model : JSON.stringify(model);
    deserializeSpec(modelStr);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      format: 'played-run',
      rejection: `model: ${message}`,
    };
  }

  // Convert model to spec
  let spec;
  try {
    const modelStr = typeof model === 'string' ? model : JSON.stringify(model);
    spec = deserializeSpec(modelStr);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      format: 'played-run',
      rejection: `model: ${message}`,
    };
  }

  // Validate guards and effects
  for (const transition of spec.transitions) {
    const guardResult = validateExpr(transition.guard ?? '');
    if (!guardResult.ok) {
      return {
        format: 'played-run',
        rejection: `Guard on ${transition.event}: ${guardResult.error}`,
      };
    }
    const effectsResult = validateEffects(transition.effects ?? '');
    if (!effectsResult.ok) {
      return {
        format: 'played-run',
        rejection: `Effects on ${transition.event}: ${effectsResult.error}`,
      };
    }
  }

  // Step 3: Extract oracle depth and validate
  const oracle = input.oracle as { maxDepth?: unknown; coverage?: unknown } | undefined;
  let maxDepth = options?.maxDepth ?? 32;
  if (oracle?.maxDepth !== undefined) {
    const oracleDepth = oracle.maxDepth as unknown;
    if (typeof oracleDepth === 'number' && [0, 2, 8, 32, 64].includes(oracleDepth)) {
      maxDepth = oracleDepth;
    }
  }

  // Extract initial state and history
  const initial = input.initial;
  const steps = Array.isArray(input.steps) ? input.steps : [];
  const history = [initial, ...steps];

  // Step 3: Call replayPlayedHistory
  const replayed = replayPlayedHistory(spec, history);
  if (!replayed) {
    return {
      format: 'played-run',
      rejection: 'one or more frames do not match the recorded spec.',
    };
  }

  // Step 4: Run BFS on the recorded spec
  const report = verifyMachine(spec, { maxDepth });
  const finalSnapshot = replayed[replayed.length - 1];
  const finalNode = spec.nodes.find((n) => n.id === finalSnapshot.nodeId);
  if (!finalNode) {
    return {
      format: 'played-run',
      rejection: 'final node not found in spec.',
    };
  }

  const goalLabel = report.shortestGoalTrace
    ? report.shortestGoalTrace.frames[report.shortestGoalTrace.frames.length - 1]?.nodeId
    : null;
  const goalNode = goalLabel ? spec.nodes.find((n) => n.id === goalLabel) : null;

  // Check if the model id matches a built-in level
  const builtInLevel = CRYPT_LEVELS.find((l) => l.spec.id === spec.id);

  let shipped: ShippedComparison | null = null;

  if (builtInLevel) {
    const builtInReport = verifyMachine(builtInLevel.spec, { maxDepth });
    const diff = diffSpecs(builtInLevel.spec, spec);
    shipped = {
      ...diff,
      report: { ...builtInReport, maxDepth },
    };
  }

  return {
    format: 'played-run',
    name: spec.name,
    fileName,
    stepCount: replayed.length - 1,
    finalNode: { label: finalNode.label, kind: finalNode.kind },
    goalLabel: goalNode?.label ?? null,
    report: { ...report, maxDepth },
    shipped,
  };
}
