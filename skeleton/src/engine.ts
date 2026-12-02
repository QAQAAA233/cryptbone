import { applyEffects, evaluateBooleanExpr, validateEffects, validateExpr } from './expr.ts';
import type {
  CausalTrace,
  ExecutionSnapshot,
  InvariantDef,
  NodeDef,
  StateMachineSpec,
  TransitionDef,
  VarMap,
  VerificationOptions,
  VerificationReport,
} from './types.ts';

function canonicalVarsKey(vars: VarMap): string {
  const keys = Object.keys(vars).sort();
  return keys.map((k) => `${k}:${JSON.stringify(vars[k])}`).join('|');
}

function stateKey(nodeId: string, vars: VarMap): string {
  return `${nodeId}#${canonicalVarsKey(vars)}`;
}

export function createInitialSnapshot(spec: StateMachineSpec): ExecutionSnapshot {
  return {
    nodeId: spec.initialNodeId,
    vars: { ...spec.initialVars },
    step: 0,
    lastTransitionId: null,
    lastEvent: null,
  };
}

export function findViolatedInvariant(
  spec: StateMachineSpec,
  vars: VarMap
): InvariantDef | null {
  for (const inv of spec.invariants) {
    if (!evaluateBooleanExpr(inv.expr, vars)) {
      return inv;
    }
  }
  return null;
}

export function getAvailableTransitions(
  spec: StateMachineSpec,
  snapshot: ExecutionSnapshot
): TransitionDef[] {
  return spec.transitions.filter(
    (t) => t.from === snapshot.nodeId && evaluateBooleanExpr(t.guard, snapshot.vars)
  );
}

export function stepMachine(
  spec: StateMachineSpec,
  snapshot: ExecutionSnapshot,
  transitionId: string
): { next: ExecutionSnapshot; violatedInvariant: InvariantDef | null } {
  const transition = spec.transitions.find((t) => t.id === transitionId);
  if (!transition) {
    throw new Error(`Transition "${transitionId}" not found`);
  }
  if (transition.from !== snapshot.nodeId) {
    throw new Error(
      `Transition "${transitionId}" expects node "${transition.from}", got "${snapshot.nodeId}"`
    );
  }
  if (!evaluateBooleanExpr(transition.guard, snapshot.vars)) {
    throw new Error(`Guard failed for transition "${transitionId}"`);
  }

  const nextVars = applyEffects(transition.effects, snapshot.vars);
  const next: ExecutionSnapshot = {
    nodeId: transition.to,
    vars: nextVars,
    step: snapshot.step + 1,
    lastTransitionId: transition.id,
    lastEvent: transition.event,
  };
  const violatedInvariant = findViolatedInvariant(spec, nextVars);
  return { next, violatedInvariant };
}

export function replayTrace(spec: StateMachineSpec, transitionIds: string[]): CausalTrace {
  const initial = createInitialSnapshot(spec);
  const nodeMap = new Map<string, NodeDef>(spec.nodes.map((n) => [n.id, n]));
  const initViolated = findViolatedInvariant(spec, initial.vars);
  if (initViolated) {
    return {
      initial,
      frames: [],
      status: 'invariant_violated',
      violatedInvariantId: initViolated.id,
      violatedInvariantName: initViolated.name,
    };
  }

  const frames: ExecutionSnapshot[] = [];
  let current = initial;
  for (const tid of transitionIds) {
    const { next, violatedInvariant } = stepMachine(spec, current, tid);
    frames.push(next);
    current = next;
    if (violatedInvariant) {
      return {
        initial,
        frames,
        status: 'invariant_violated',
        violatedInvariantId: violatedInvariant.id,
        violatedInvariantName: violatedInvariant.name,
      };
    }
  }

  const currentNode = nodeMap.get(current.nodeId);
  if (currentNode?.kind === 'goal') {
    return { initial, frames, status: 'goal_reached' };
  }
  if (currentNode?.kind === 'hazard') {
    return { initial, frames, status: 'deadlock' };
  }
  if (getAvailableTransitions(spec, current).length === 0) {
    return { initial, frames, status: 'deadlock' };
  }
  return { initial, frames, status: 'ok' };
}

export const VERIFICATION_DEPTH_CHOICES = [0, 2, 8, 32, 64] as const;
export const DEFAULT_VERIFICATION_DEPTH = 32;

export function getVerificationCoverage(
  report: Pick<VerificationReport, 'exploredStates' | 'truncated'>
): 'complete' | 'partial' | 'invalid' {
  if (report.exploredStates === 0) return 'invalid';
  return report.truncated ? 'partial' : 'complete';
}

export function verifyMachine(
  spec: StateMachineSpec,
  options: VerificationOptions = {}
): VerificationReport {
  const start = performance.now();
  const maxStates = options.maxStates ?? 2500;
  const maxDepth = options.maxDepth ?? DEFAULT_VERIFICATION_DEPTH;
  const maxDeadlocks = options.maxDeadlocks ?? 5;
  const maxViolations = options.maxViolations ?? 5;

  const nodeMap = new Map<string, NodeDef>(spec.nodes.map((n) => [n.id, n]));
  const initial = createInitialSnapshot(spec);

  const visited = new Set<string>();
  const reachableNodes = new Set<string>();
  const deadlockTraces: CausalTrace[] = [];
  const invariantViolations: CausalTrace[] = [];
  let shortestGoalTrace: CausalTrace | null = null;
  let exploredTransitions = 0;
  let truncated = false;
  let foundCounterexample = false;

  const initViolation = findViolatedInvariant(spec, initial.vars);
  if (initViolation) {
    invariantViolations.push({
      initial,
      frames: [],
      status: 'invariant_violated',
      violatedInvariantId: initViolation.id,
      violatedInvariantName: initViolation.name,
    });
    reachableNodes.add(initial.nodeId);
    const allIds = spec.nodes.map((n) => n.id);
    return {
      exploredStates: 1,
      exploredTransitions: 0,
      truncated: false,
      reachableNodeIds: [initial.nodeId],
      unreachableNodeIds: allIds.filter((id) => id !== initial.nodeId),
      deadlockTraces,
      invariantViolations,
      shortestGoalTrace: null,
      isSound: false,
      durationMs: Math.round((performance.now() - start) * 100) / 100,
    };
  }

  interface QueueItem {
    snapshot: ExecutionSnapshot;
    frames: ExecutionSnapshot[];
  }

  const queue: QueueItem[] = [{ snapshot: initial, frames: [] }];
  visited.add(stateKey(initial.nodeId, initial.vars));
  let head = 0;

  while (head < queue.length) {
    const { snapshot, frames } = queue[head++];
    reachableNodes.add(snapshot.nodeId);
    const node = nodeMap.get(snapshot.nodeId);

    if (node?.kind === 'goal') {
      if (!shortestGoalTrace) {
        shortestGoalTrace = { initial, frames, status: 'goal_reached' };
      }
      continue;
    }

    if (node?.kind === 'hazard') {
      foundCounterexample = true;
      if (deadlockTraces.length < maxDeadlocks) {
        deadlockTraces.push({ initial, frames, status: 'deadlock' });
      }
      continue;
    }

    const enabled = getAvailableTransitions(spec, snapshot);
    if (enabled.length === 0) {
      foundCounterexample = true;
      if (deadlockTraces.length < maxDeadlocks) {
        deadlockTraces.push({ initial, frames, status: 'deadlock' });
      }
      continue;
    }

    if (frames.length >= maxDepth) {
      truncated = true;
      continue;
    }

    for (const tr of enabled) {
      exploredTransitions++;
      const { next, violatedInvariant } = stepMachine(spec, snapshot, tr.id);
      const nextFrames = [...frames, next];

      if (violatedInvariant) {
        foundCounterexample = true;
        reachableNodes.add(next.nodeId);
        if (invariantViolations.length < maxViolations) {
          invariantViolations.push({
            initial,
            frames: nextFrames,
            status: 'invariant_violated',
            violatedInvariantId: violatedInvariant.id,
            violatedInvariantName: violatedInvariant.name,
          });
        }
        continue;
      }

      const key = stateKey(next.nodeId, next.vars);
      if (!visited.has(key)) {
        if (visited.size >= maxStates) {
          truncated = true;
          continue;
        }
        visited.add(key);
        queue.push({ snapshot: next, frames: nextFrames });
      }
    }
  }

  const allNodeIds = spec.nodes.map((n) => n.id);
  const reachableNodeIds = allNodeIds.filter((id) => reachableNodes.has(id));
  const unreachableNodeIds = allNodeIds.filter((id) => !reachableNodes.has(id));

  return {
    exploredStates: visited.size,
    exploredTransitions,
    truncated,
    reachableNodeIds,
    unreachableNodeIds,
    deadlockTraces,
    invariantViolations,
    shortestGoalTrace,
    isSound: !truncated && !foundCounterexample,
    durationMs: Math.round((performance.now() - start) * 100) / 100,
  };
}

export function serializeSpec(spec: StateMachineSpec): string {
  return JSON.stringify(spec, null, 2);
}

export function deserializeSpec(raw: string): StateMachineSpec {
  const parsed = JSON.parse(raw) as Partial<StateMachineSpec>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Spec JSON must be an object');
  }
  if (typeof parsed.id !== 'string' || typeof parsed.name !== 'string') {
    throw new Error('Spec requires string "id" and "name"');
  }
  if (typeof parsed.initialNodeId !== 'string' || !Array.isArray(parsed.nodes)) {
    throw new Error('Spec requires "initialNodeId" and "nodes" array');
  }
  if (!Array.isArray(parsed.transitions) || !Array.isArray(parsed.invariants)) {
    throw new Error('Spec requires "transitions" and "invariants" arrays');
  }
  return {
    id: parsed.id,
    name: parsed.name,
    domain: parsed.domain ?? 'workflow',
    description: parsed.description ?? '',
    initialNodeId: parsed.initialNodeId,
    initialVars: parsed.initialVars ?? {},
    nodes: parsed.nodes,
    transitions: parsed.transitions,
    invariants: parsed.invariants,
  };
}

/**
 * Parse a machine that came from a file someone else wrote: structure, references between parts, and every rule.
 * Throws with a message that names the broken part, so a bad file is refused before a search starts.
 */
export function parseUntrustedSpec(raw: string): StateMachineSpec {
  const spec = deserializeSpec(raw);
  const need = (ok: unknown, message: string) => {
    if (!ok) throw new Error(message);
  };
  const text = (...values: unknown[]) => values.every((v) => typeof v === 'string');

  need(
    typeof spec.initialVars === 'object' &&
      Object.values(spec.initialVars).every((v) => ['number', 'boolean', 'string'].includes(typeof v)),
    'A starting variable is not a number, true/false or text.'
  );
  for (const node of spec.nodes) {
    need(node && text(node.id, node.label) && ['normal', 'goal', 'hazard'].includes(node.kind), 'A node is incomplete.');
  }
  const ids = new Set(spec.nodes.map((n) => n.id));
  need(ids.has(spec.initialNodeId), 'The starting node is missing.');
  for (const t of spec.transitions) {
    need(t && text(t.id, t.event, t.guard ?? '', t.effects ?? ''), 'A transition is incomplete.');
    need(ids.has(t.from) && ids.has(t.to), `Transition ${t.event} uses a node that does not exist.`);
    const guard = validateExpr(t.guard ?? '');
    if (!guard.ok) throw new Error(`Guard on ${t.event}: ${guard.error}`);
    const effects = validateEffects(t.effects ?? '');
    if (!effects.ok) throw new Error(`Effects on ${t.event}: ${effects.error}`);
  }
  for (const rule of spec.invariants) {
    need(rule && text(rule.id, rule.name, rule.expr) && rule.expr.trim(), 'An invariant is incomplete.');
    const expr = validateExpr(rule.expr);
    if (!expr.ok) throw new Error(`Invariant ${rule.name}: ${expr.error}`);
  }
  return spec;
}
