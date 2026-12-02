import {
  replayTrace, verifyMachine, VERIFICATION_DEPTH_CHOICES,
  type CausalTrace, type StateMachineSpec, type VerificationReport,
} from '@cryptbone/core';

export const REPLAY_STORAGE_KEY = 'cryptbone.wraithtrace.replay.v1';
const statuses = ['goal_reached', 'deadlock', 'invariant_violated'] as const;
type WitnessStatus = typeof statuses[number];
type Point = {
  version: 1; preset: string; model: string; depth: number;
  status: WitnessStatus; invariant: string | null; transitions: string[]; step: number;
};
const okDepth = (n: number) => (VERIFICATION_DEPTH_CHOICES as readonly number[]).includes(n);
const sortedVars = (v: StateMachineSpec['initialVars']) =>
  Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);

// Local model identity, not authentication. Restoration independently proves the witness in core.
// Node coordinates and labels are view-only. User-authored semantic edits are never persisted.
export function replayModelTag(s: StateMachineSpec): string {
  const raw = JSON.stringify([
    s.id, s.initialNodeId, sortedVars(s.initialVars), s.nodes.map(({ id, kind }) => [id, kind]),
    s.transitions.map(t => [t.id, t.from, t.to, t.event, t.guard, t.effects]),
    s.invariants.map(i => [i.id, i.name, i.expr]),
  ]);
  let a = 0xcbf29ce484222325n;
  for (let i = 0; i < raw.length; i++) {
    a = BigInt.asUintN(64, (a ^ BigInt(raw.charCodeAt(i))) * 0x100000001b3n);
  }
  return a.toString(16).padStart(16, '0');
}
export function replayTraceKey(t: CausalTrace) {
  return JSON.stringify([t.status, t.violatedInvariantId ?? null, t.frames.map(f => f.lastTransitionId)]);
}
export function reportTraces(r: VerificationReport): CausalTrace[] {
  return [...r.invariantViolations, ...r.deadlockTraces, ...(r.shortestGoalTrace ? [r.shortestGoalTrace] : [])];
}
export function replayScope(model: string, depth: number, key: string) {
  return JSON.stringify([model, depth, key]);
}
function witness(t: CausalTrace): Pick<Point, 'status' | 'invariant' | 'transitions'> | null {
  if (!statuses.includes(t.status as WitnessStatus) || t.frames.length > 64) return null;
  const transitions = t.frames.map(f => f.lastTransitionId);
  if (!transitions.every((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100)) return null;
  return {status:t.status as WitnessStatus,invariant:t.violatedInvariantId ?? null,transitions};
}
export function makeReplayPoint(spec: StateMachineSpec, preset: StateMachineSpec, depth: number, t: CausalTrace, step: number): string | null {
  const w = witness(t);
  if (!w || !okDepth(depth) || !Number.isSafeInteger(step) || step < 0 || step > t.frames.length ||
      replayModelTag(spec) !== replayModelTag(preset)) return null;
  const value:Point={version:1,preset:preset.id,model:replayModelTag(preset),depth,...w,step};
  return JSON.stringify(value);
}

function parsePoint(raw: string): Point | null {
  if (raw.length > 8000) return null;
  try {
    const x:Point = JSON.parse(raw);
    if (!x || Object.keys(x).sort().join(',') !== 'depth,invariant,model,preset,status,step,transitions,version' ||
        x.version !== 1 || typeof x.preset !== 'string' || !/^[a-z0-9-]{1,80}$/.test(x.preset) ||
        typeof x.model !== 'string' || !/^[a-f0-9]{16}$/.test(x.model) ||
        !okDepth(x.depth) || !statuses.includes(x.status) ||
        (x.invariant !== null && (typeof x.invariant !== 'string' || x.invariant.length > 100)) ||
        !Array.isArray(x.transitions) || x.transitions.length > 64 ||
        !x.transitions.every(t => typeof t === 'string' && t.length > 0 && t.length <= 100) ||
        !Number.isSafeInteger(x.step) || x.step < 0 || x.step > x.transitions.length || x.transitions.length > x.depth) return null;
    return x;
  } catch { return null; }
}

const framesOf = (t:CausalTrace) => JSON.stringify([t.initial,...t.frames].map(f => [
  f.nodeId, f.step, f.lastTransitionId, f.lastEvent, sortedVars(f.vars),
]));
export function restoreReplayPoint(raw: string, builtIns: readonly StateMachineSpec[]) {
  const point = parsePoint(raw);
  const spec = point ? builtIns.find(s => s.id === point.preset) : null;
  if (!point || !spec || replayModelTag(spec) !== point.model) return null;
  const key = JSON.stringify([point.status, point.invariant, point.transitions]);
  try {
    const report = verifyMachine(spec, {maxDepth: point.depth});
    const matching = reportTraces(report).filter(t => replayTraceKey(t) === key);
    if (matching.length !== 1) return null;
    const rerun = replayTrace(spec, point.transitions);
    if (replayTraceKey(rerun) !== key || framesOf(matching[0]) !== framesOf(rerun)) return null;
    return {spec, depth:point.depth, step:point.step, key, snapshot:[rerun.initial,...rerun.frames][point.step]};
  } catch { return null; }
}
