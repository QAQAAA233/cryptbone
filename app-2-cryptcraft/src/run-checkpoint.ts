import { createInitialSnapshot, stepMachine, type ExecutionSnapshot, type StateMachineSpec } from '@cryptbone/core';
import type { CryptLevel } from './levels';

export const RUN_CHECKPOINT_KEY = 'cryptbone.cryptcraft.run.v1';
export const CAMPAIGN_CHECKPOINT_KEY = 'cryptbone.cryptcraft.campaign.v1';
export const MAX_SAVED_MOVES = 256;
const MAX_RUN_BYTES = 14000;
type Variant = 'original' | 'purified';
type SavedRun = { version: 1; level: string; variant: Variant; model: string; moves: string[] };

function sortedVars(vars: ExecutionSnapshot['vars']) {
  return Object.entries(vars).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}
// Local version identity, not an authorization mechanism. Only the shipped graph is replayed.
function modelTag(spec: StateMachineSpec) {
  const identity = JSON.stringify([
    spec.id, spec.initialNodeId, sortedVars(spec.initialVars), spec.nodes.map(n => [n.id, n.kind]),
    spec.transitions.map(t => [t.id, t.from, t.to, t.event, t.guard, t.effects]),
    spec.invariants.map(i => [i.id, i.expr]),
  ]);
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < identity.length; i++)
    hash = BigInt.asUintN(64, (hash ^ BigInt(identity.charCodeAt(i))) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0');
}

function canonical(level: CryptLevel, variant: Variant): StateMachineSpec | null {
  if (variant === 'original') return level.spec;
  const fix = level.softlockShowcase;
  if (!fix) return null;
  return {
    ...level.spec,
    transitions: level.spec.transitions.map(t => t.id === fix.transitionId ? { ...t, guard: fix.newGuard } : t),
  };
}

function restoreHistory(spec: StateMachineSpec, moves: readonly string[]) {
  if (moves.length > MAX_SAVED_MOVES) return null;
  try {
    let current = createInitialSnapshot(spec);
    const history = [current];
    const kinds = new Map(spec.nodes.map(node => [node.id, node.kind]));
    for (const move of moves) {
      if (kinds.get(current.nodeId) !== 'normal') return null;
      current = stepMachine(spec, current, move).next;
      history.push(current);
    }
    return history;
  } catch { return null; }
}

const snapshotTag = (s: ExecutionSnapshot) =>
  JSON.stringify([s.nodeId, s.step, s.lastTransitionId, s.lastEvent, sortedVars(s.vars)]);

export function makeRunCheckpoint(level: CryptLevel, spec: StateMachineSpec, live: readonly ExecutionSnapshot[]) {
  const model = modelTag(spec);
  const variant: Variant = modelTag(level.spec) === model ? 'original' : 'purified';
  const source = canonical(level, variant);
  if (live.length < 1 || live.length > MAX_SAVED_MOVES + 1 || !source || modelTag(source) !== model) return null;
  const moves = live.slice(1).map(s => s.lastTransitionId);
  if (!moves.every((id): id is string => typeof id === 'string')) return null;
  const replay = restoreHistory(source, moves);
  if (!replay || replay.some((s, i) => snapshotTag(s) !== snapshotTag(live[i]))) return null;
  const saved: SavedRun = { version: 1, level: level.spec.id, variant, model, moves };
  return JSON.stringify(saved);
}

export function restoreRunCheckpoint(raw: string, levels: readonly CryptLevel[]) {
  if (raw.length > MAX_RUN_BYTES) return null;
  try {
    const x = JSON.parse(raw) as SavedRun;
    if (!x || Object.keys(x).sort().join(',') !== 'level,model,moves,variant,version' ||
        x.version !== 1 || typeof x.level !== 'string' || typeof x.model !== 'string' ||
        !/^[a-f0-9]{16}$/.test(x.model) || (x.variant !== 'original' && x.variant !== 'purified') ||
        !Array.isArray(x.moves) || x.moves.length > MAX_SAVED_MOVES ||
        !x.moves.every(id => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/.test(id))) return null;
    const levelIdx = levels.findIndex(level => level.spec.id === x.level);
    if (levelIdx < 0) return null;
    const spec = canonical(levels[levelIdx], x.variant);
    if (!spec || modelTag(spec) !== x.model) return null;
    const history = restoreHistory(spec, x.moves);
    return history ? { levelIdx, spec, history } : null;
  } catch { return null; }
}

type CampaignData = { active: string; saves: Record<string, string> };
type RestoredRun = NonNullable<ReturnType<typeof restoreRunCheckpoint>>;
type ReadStorage = Pick<Storage, 'getItem'>;

function readCampaign(storage: ReadStorage, levels: readonly CryptLevel[]): CampaignData | null | false {
  const raw = storage.getItem(CAMPAIGN_CHECKPOINT_KEY);
  if (raw === null) {
    // Migrate the previous single-slot save in memory before the first write.
    // Keep its original key untouched so a source rollback can still read it.
    const legacy = storage.getItem(RUN_CHECKPOINT_KEY);
    if (legacy === null) return null;
    const restored = restoreRunCheckpoint(legacy, levels);
    if (!restored) return false;
    const active = levels[restored.levelIdx].spec.id;
    return { active, saves: { [active]: legacy } };
  }
  if (raw.length > 512 + levels.length * (2 * MAX_RUN_BYTES + 256)) return false;
  try {
    const x = JSON.parse(raw);
    if (!x || Object.keys(x).sort().join(',') !== 'active,saves,version' ||
        x.version !== 1 || !x.saves || typeof x.saves !== 'object' || Array.isArray(x.saves) ||
        !levels.some(level => level.spec.id === x.active)) return false;
    const saves: Record<string, string> = Object.fromEntries(levels.flatMap(({ spec }) => {
      const leaf = x.saves[spec.id];
      return typeof leaf === 'string' && leaf.length <= MAX_RUN_BYTES ? [[spec.id, leaf]] : [];
    }));
    return { active: x.active, saves };
  } catch { return false; }
}

type CampaignRun =
  | { status: 'fresh' | 'incompatible'; checkpoint: string | null }
  | { status: 'restored'; checkpoint: string; run: RestoredRun };

function slotCheckpoint(data: CampaignData | null | false, id: string) {
  return data ? data.saves[id] ?? null : null;
}

function readCampaignRun(
  data: CampaignData | null | false,
  levels: readonly CryptLevel[],
  levelIdx?: number,
): CampaignRun {
  if (data === null) return { status: 'fresh', checkpoint: null };
  if (data === false) return { status: 'incompatible', checkpoint: null };
  const id = levelIdx === undefined ? data.active : levels[levelIdx].spec.id;
  const checkpoint = slotCheckpoint(data, id);
  if (checkpoint === null) return { status: levelIdx === undefined ? 'incompatible' : 'fresh', checkpoint };
  const run = restoreRunCheckpoint(checkpoint, levels);
  if (!run || levels[run.levelIdx].spec.id !== id) return { status: 'incompatible', checkpoint };
  return { status: 'restored', checkpoint, run };
}

export function restoreCampaignRun(storage: ReadStorage, levels: readonly CryptLevel[], levelIdx?: number) {
  return readCampaignRun(readCampaign(storage, levels), levels, levelIdx);
}

// A tab can only replace the canonical trail it last saw. Compare the one
// changed slot, not the full campaign, so another level can save independently.
export function persistBuiltInRunCheckpoint(
  storage: ReadStorage & Pick<Storage, 'setItem'>,
  levels: readonly CryptLevel[],
  levelIdx: number,
  spec: StateMachineSpec,
  history: readonly ExecutionSnapshot[],
  expected: string | null,
): { status: 'saved'; checkpoint: string } | { status: 'practice' } | { status: 'stale'; current: CampaignRun } {
  const level = levels[levelIdx];
  const saved = makeRunCheckpoint(level, spec, history);
  if (saved === null) return { status: 'practice' };
  const previous = readCampaign(storage, levels);
  const active = level.spec.id;
  if (slotCheckpoint(previous, active) !== expected) {
    return { status: 'stale', current: readCampaignRun(previous, levels, levelIdx) };
  }
  const saves = { ...(previous ? previous.saves : {}), [active]: saved };
  storage.setItem(CAMPAIGN_CHECKPOINT_KEY, JSON.stringify({ version: 1, active, saves }));
  return { status: 'saved', checkpoint: saved };
}
