import { createInitialSnapshot, stepMachine, validateEffects, validateExpr, type ExecutionSnapshot, type StateMachineSpec } from '@cryptbone/core';

function sameSnapshot(a: ExecutionSnapshot, b: ExecutionSnapshot): boolean {
  const vars = Object.keys(a.vars);
  return a.nodeId === b.nodeId && a.step === b.step && a.lastEvent === b.lastEvent &&
    a.lastTransitionId === b.lastTransitionId && vars.length === Object.keys(b.vars).length &&
    vars.every(key => Object.hasOwn(b.vars, key) && Object.is(a.vars[key], b.vars[key]));
}

// Verify the actual played frames, not just whether the same doors have names in both models.
export function replayPlayedHistory(spec: StateMachineSpec, history: readonly ExecutionSnapshot[]) {
  if (history.length === 0) return null;
  try {
    const initial = createInitialSnapshot(spec);
    if (!sameSnapshot(initial, history[0])) return null;
    const kinds = new Map(spec.nodes.map(node => [node.id, node.kind]));
    const replayed = [initial];
    let previous = initial;
    for (const frame of history.slice(1)) {
      if (!frame.lastTransitionId || kinds.get(previous.nodeId) !== 'normal') return null;
      const { next } = stepMachine(spec, previous, frame.lastTransitionId);
      if (!sameSnapshot(next, frame)) return null;
      replayed.push(next);
      previous = next;
    }
    return replayed;
  } catch {
    return null;
  }
}

export function practiceRulesAreComplete(spec: StateMachineSpec) {
  return spec.transitions.every(tr => validateExpr(tr.guard ?? '').ok && validateEffects(tr.effects ?? '').ok);
}

export function classifyPracticeRuleEdit(spec: StateMachineSpec, history: readonly ExecutionSnapshot[]) {
  if (!practiceRulesAreComplete(spec)) return 'unfinished';
  if (history.length <= 1) return 'compatible';
  return replayPlayedHistory(spec, history) ? 'compatible' : 'incompatible';
}

export function makeRunEvidence(
  spec: StateMachineSpec,
  history: readonly ExecutionSnapshot[],
  runKind: 'built-in' | 'practice',
  oracle: { maxDepth: number; coverage: 'complete' | 'partial' | 'invalid' },
) {
  if (oracle.coverage === 'invalid') return null;
  const replayed = replayPlayedHistory(spec, history);
  if (!replayed) return null;
  return {
    format: 'cryptcraft.played-run',
    version: 1,
    levelId: spec.id,
    runKind,
    oracle,
    model: spec,
    initial: replayed[0],
    steps: replayed.slice(1),
    current: replayed[replayed.length - 1],
  };
}
