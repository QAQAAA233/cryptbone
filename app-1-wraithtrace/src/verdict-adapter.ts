import {
  deserializeSpec,
  validateEffects,
  validateExpr,
  verifyMachine,
  diffSpecs,
  type StateMachineSpec,
  type VerdictFacts,
} from '@cryptbone/core';
import { readMachineJson } from './machine_import.ts';
import { WRAITHTRACE_PRESETS } from './presets.ts';

export function buildMachineJsonFacts(
  raw: string,
  options?: { maxDepth?: number; fileName?: string | null },
): VerdictFacts {
  const maxDepth = options?.maxDepth ?? 32;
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

  // Step 2: Structural validation with deserializeSpec
  let exportedSpec: StateMachineSpec;
  try {
    exportedSpec = deserializeSpec(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      format: 'machine-json',
      rejection: message,
    };
  }

  // Validate every guard, effect and invariant on the exported spec
  for (const transition of exportedSpec.transitions) {
    const guardResult = validateExpr(transition.guard ?? '');
    if (!guardResult.ok) {
      return {
        format: 'machine-json',
        rejection: `Guard on ${transition.event}: ${guardResult.error}`,
      };
    }
    const effectsResult = validateEffects(transition.effects ?? '');
    if (!effectsResult.ok) {
      return {
        format: 'machine-json',
        rejection: `Effects on ${transition.event}: ${effectsResult.error}`,
      };
    }
  }

  for (const invariant of exportedSpec.invariants) {
    const result = validateExpr(invariant.expr);
    if (!result.ok) {
      return {
        format: 'machine-json',
        rejection: `Invariant ${invariant.name}: ${result.error}`,
      };
    }
  }

  // Step 3: Attempt to find a preset match by id
  let shippedImport: ReturnType<typeof readMachineJson> | null = null;
  try {
    shippedImport = readMachineJson(raw, WRAITHTRACE_PRESETS.map((p) => p.spec));
  } catch (err) {
    // If the id matched but readMachineJson threw, propagate the error
    const record = parsed as { id?: unknown } | null;
    const matchedPreset = WRAITHTRACE_PRESETS.some((p) => p.spec.id === record?.id);
    if (matchedPreset) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        format: 'machine-json',
        rejection: message,
      };
    }
    // Otherwise, the id didn't match a preset, so continue without a shipped spec
  }

  // Step 4: Run BFS on the exported spec
  const exportedReport = verifyMachine(exportedSpec, { maxDepth });

  // If we have a shipped match, run BFS on the original shipped preset and compute diffs
  if (shippedImport) {
    const presetSpec = WRAITHTRACE_PRESETS[shippedImport.presetIdx].spec;
    const shippedReport = verifyMachine(presetSpec, { maxDepth });
    const diff = diffSpecs(presetSpec, exportedSpec);
    return {
      format: 'machine-json',
      name: exportedSpec.name,
      fileName,
      report: { ...exportedReport, maxDepth },
      shipped: {
        ...diff,
        report: { ...shippedReport, maxDepth },
      },
    };
  }

  // No preset match: return only the exported spec
  return {
    format: 'machine-json',
    name: exportedSpec.name,
    fileName,
    report: { ...exportedReport, maxDepth },
    shipped: null,
  };
}
