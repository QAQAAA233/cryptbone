import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, stepMachine, type ExecutionSnapshot, type StateMachineSpec } from '@cryptbone/core';
import { CRYPT_LEVELS } from '../src/levels';
import { CAMPAIGN_CHECKPOINT_KEY, makeRunCheckpoint, MAX_SAVED_MOVES, persistBuiltInRunCheckpoint, restoreCampaignRun, restoreRunCheckpoint, RUN_CHECKPOINT_KEY } from '../src/run-checkpoint';

const [foyer, levers, gargoyle, vault] = CRYPT_LEVELS;

function play(spec: StateMachineSpec, moves: string[]) {
  const history = [createInitialSnapshot(spec)];
  for (const id of moves) history.push(stepMachine(spec, history[history.length - 1], id).next);
  return history;
}
const load = (raw: string) => restoreRunCheckpoint(raw, CRYPT_LEVELS);
const browser = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
};
const save = (storage: ReturnType<typeof browser>, idx: number, spec: StateMachineSpec, history: ExecutionSnapshot[]) =>
  persistBuiltInRunCheckpoint(storage, CRYPT_LEVELS, idx, spec, history,
    restoreCampaignRun(storage, CRYPT_LEVELS, idx).checkpoint).status === 'saved';
const read = (storage: ReturnType<typeof browser>, idx?: number) => restoreCampaignRun(storage, CRYPT_LEVELS, idx);
function readHistory(storage: ReturnType<typeof browser>, idx?: number) {
  const result = read(storage, idx);
  return result.status === 'restored' ? result.run.history : null;
}


describe('a CryptCraft run is reconstructible from shipped rules', () => {
  it('resumes the full legal trail and its exact inventory for Undo, without serializing snapshots', () => {
    const history = play(foyer.spec, ['c1_shrine','c1_back_foyer','c1_reliquary']);
    const raw = makeRunCheckpoint(foyer, foyer.spec, history)!;
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['level','model','moves','variant','version']);
    expect(load(raw)?.history).toEqual(history);
    expect(load(raw)?.history.slice(0, -1)).toEqual(history.slice(0, -1));
  });

  it('keeps the shipped Purify showcase on its own version and can restore the win or explicit restart', () => {
    const spec = { ...vault.spec, transitions: vault.spec.transitions.map(t =>
      t.id === vault.softlockShowcase?.transitionId ? { ...t, guard: vault.softlockShowcase.newGuard } : t
    ) };
    const win = play(spec, ['c4_enter_vault','c4_escape']);
    expect(load(makeRunCheckpoint(vault, spec, win)!)?.history).toEqual(win);
    expect(load(makeRunCheckpoint(vault, spec, play(spec, []))!)?.spec).toEqual(spec);
  });

  it('keeps a legitimate hazard outcome but rejects the wrong guard and malformed or foreign history', () => {
    const hazard = play(foyer.spec, ['c1_dark_pit']);
    const raw = makeRunCheckpoint(foyer, foyer.spec, hazard)!;
    expect(load(raw)?.history).toEqual(hazard);
    const record = JSON.parse(raw);
    for (const patch of [
      { version: 2 }, { level: 'not-shipped' }, { model: '1111111111111111' }, { variant: 'purified' },
      { moves: ['c1_escape'] }, { moves: ['c1_dark_pit','c1_shrine'] }, { moves: [2] },
      { moves: Array(MAX_SAVED_MOVES + 1).fill('c1_shrine') }, { vars: { torch: true } },
    ]) expect(load(JSON.stringify({ ...record, ...patch }))).toBeNull();
    expect(load('{bad-json')).toBeNull();
  });

  it('declines a custom ruleset or inventory that was not the result of the legal trail', () => {
    const normal = play(foyer.spec, ['c1_shrine']);
    const custom = { ...foyer.spec, transitions: foyer.spec.transitions.map(t => ({ ...t, guard: 'true' })) };
    expect(makeRunCheckpoint(foyer, custom, normal)).toBeNull();
    expect(makeRunCheckpoint(foyer, foyer.spec, [normal[0], { ...normal[1], vars: {} }])).toBeNull();
  });

  it('keeps the previous built-in checkpoint when a Studio experiment cannot be saved', () => {
    const storage = browser();
    const official = play(foyer.spec, ['c1_shrine', 'c1_back_foyer']);
    const custom = { ...foyer.spec, transitions: foyer.spec.transitions.map(t =>
      t.id === 'c1_shrine' ? { ...t, guard: 'true' } : t
    ) };

    expect(save(storage, 0, custom, official)).toBe(false);
    expect(storage.getItem(CAMPAIGN_CHECKPOINT_KEY)).toBeNull();
    expect(save(storage, 0, foyer.spec, official)).toBe(true);
    const before = storage.getItem(CAMPAIGN_CHECKPOINT_KEY);
    const trial = play(custom, ['c1_shrine', 'c1_back_foyer', 'c1_reliquary']);
    expect(save(storage, 0, custom, trial)).toBe(false);
    expect(storage.getItem(CAMPAIGN_CHECKPOINT_KEY)).toBe(before);
    expect(readHistory(storage, 0)).toEqual(official);
  });

  it('migrates the single old checkpoint without modifying its bytes and restores I, II and III independently', () => {
    const storage = browser();
    const first = play(foyer.spec, ['c1_shrine', 'c1_back_foyer']);
    const second = play(levers.spec, ['c2_alcove']);
    const third = play(gargoyle.spec, ['c3_cellar']);
    const legacy = makeRunCheckpoint(foyer, foyer.spec, first)!;
    storage.setItem(RUN_CHECKPOINT_KEY, legacy);

    expect(readHistory(storage)).toEqual(first);
    expect(read(storage, 1)).toEqual({ status: 'fresh', checkpoint: null });
    expect(storage.getItem(CAMPAIGN_CHECKPOINT_KEY)).toBeNull();
    expect(save(storage, 1, levers.spec, second)).toBe(true);
    expect(save(storage, 2, gargoyle.spec, third)).toBe(true);
    expect(readHistory(storage)).toEqual(third);
    expect(readHistory(storage, 0)).toEqual(first);
    expect(readHistory(storage, 1)).toEqual(second);
    expect(readHistory(storage, 2)).toEqual(third);
    expect(storage.getItem(RUN_CHECKPOINT_KEY)).toBe(legacy);

    const restart = play(levers.spec, []);
    expect(save(storage, 1, levers.spec, restart)).toBe(true);
    expect(readHistory(storage)).toEqual(restart);
    expect(readHistory(storage, 0)).toEqual(first);
    expect(readHistory(storage, 2)).toEqual(third);
    expect(storage.getItem(RUN_CHECKPOINT_KEY)).toBe(legacy);
  });

  it('rejects mismatched slots without replacing valid neighbors or falling back to old completion', () => {
    const storage = browser();
    const first = play(foyer.spec, ['c1_shrine']);
    const second = play(levers.spec, ['c2_alcove']);
    const leaf = makeRunCheckpoint(foyer, foyer.spec, first)!;
    storage.setItem(RUN_CHECKPOINT_KEY, leaf);
    save(storage, 0, foyer.spec, first);
    save(storage, 1, levers.spec, second);
    const raw = JSON.parse(storage.getItem(CAMPAIGN_CHECKPOINT_KEY)!);
    raw.saves[levers.spec.id] = leaf;
    storage.setItem(CAMPAIGN_CHECKPOINT_KEY, JSON.stringify(raw));
    expect(read(storage)).toEqual({ status: 'incompatible', checkpoint: leaf });
    expect(read(storage, 1)).toEqual({ status: 'incompatible', checkpoint: leaf });
    expect(readHistory(storage, 0)).toEqual(first);
  });

  it('does not certify an edited-rule shortcut when it reaches the exit or when built-in rules are restored', () => {
    const custom = { ...foyer.spec, transitions: foyer.spec.transitions.map(t =>
      t.id === 'c1_escape' ? { ...t, guard: 'true' } : t
    ) };
    const trial = play(custom, ['c1_shrine', 'c1_back_foyer', 'c1_shrine', 'c1_escape']);
    expect(foyer.spec.nodes.find(n => n.id === trial.at(-1)?.nodeId)?.kind).toBe('goal');
    expect(makeRunCheckpoint(foyer, custom, trial)).toBeNull();
    expect(makeRunCheckpoint(foyer, foyer.spec, trial)).toBeNull();
    const canonical = play(foyer.spec,
      ['c1_shrine', 'c1_back_foyer', 'c1_reliquary', 'c1_reliquary_shrine', 'c1_escape']);
    expect(load(makeRunCheckpoint(foyer, foyer.spec, canonical)!)?.history).toEqual(canonical);
  });
});


describe('campaign saves from separate browser tabs', () => {
  it('refuses a stale write to the same chapter after another tab Purifies it', () => {
    const storage = browser();
    expect(save(storage, 3, vault.spec, play(vault.spec, []))).toBe(true);
    const observed = read(storage, 3).checkpoint;
    const purified = { ...vault.spec, transitions: vault.spec.transitions.map(t =>
      t.id === vault.softlockShowcase?.transitionId ? { ...t, guard: vault.softlockShowcase.newGuard } : t
    ) };
    const advanced = play(purified, ['c4_enter_vault']);
    expect(save(storage, 3, purified, advanced)).toBe(true);
    const bytes = storage.getItem(CAMPAIGN_CHECKPOINT_KEY);
    const stale = persistBuiltInRunCheckpoint(storage, CRYPT_LEVELS, 3, vault.spec,
      play(vault.spec, ['c4_cell']), observed);
    expect(stale.status).toBe('stale');
    if (stale.status === 'stale' && stale.current.status === 'restored') {
      expect(stale.current.run.history).toEqual(advanced);
    } else throw new Error('Latest valid chapter should remain restorable');
    expect(storage.getItem(CAMPAIGN_CHECKPOINT_KEY)).toBe(bytes);
  });

  it('lets another touched chapter save without changing earlier bytes and allows an intentional same-tab restart', () => {
    const storage = browser();
    const i = read(storage, 0).checkpoint;
    const ii = read(storage, 1).checkpoint;
    const a = play(foyer.spec, ['c1_shrine']);
    const b = play(levers.spec, ['c2_alcove']);
    expect(persistBuiltInRunCheckpoint(storage, CRYPT_LEVELS, 0, foyer.spec, a, i).status).toBe('saved');
    const first = read(storage, 0).checkpoint;
    expect(persistBuiltInRunCheckpoint(storage, CRYPT_LEVELS, 1, levers.spec, b, ii).status).toBe('saved');
    expect(read(storage, 0).checkpoint).toBe(first);
    const restart = persistBuiltInRunCheckpoint(storage, CRYPT_LEVELS, 1, levers.spec,
      play(levers.spec, []), read(storage, 1).checkpoint);
    expect(restart.status).toBe('saved');
    expect(readHistory(storage, 1)).toHaveLength(1);
    expect(read(storage, 0).checkpoint).toBe(first);
  });

  it('does not overwrite a newer history when the expected slot was empty', () => {
    const storage = browser();
    const observed = read(storage, 0).checkpoint;
    expect(observed).toBeNull();
    expect(save(storage, 0, foyer.spec, play(foyer.spec, ['c1_shrine']))).toBe(true);
    const original = storage.getItem(CAMPAIGN_CHECKPOINT_KEY);
    expect(persistBuiltInRunCheckpoint(storage, CRYPT_LEVELS, 0, foyer.spec, play(foyer.spec, []), observed)
      .status).toBe('stale');
    expect(storage.getItem(CAMPAIGN_CHECKPOINT_KEY)).toBe(original);
  });
});
