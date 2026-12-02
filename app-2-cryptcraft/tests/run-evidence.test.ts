import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, stepMachine, type StateMachineSpec, formatVerdict } from '@cryptbone/core';
import { CRYPT_LEVELS } from '../src/levels';
import { classifyPracticeRuleEdit, makeRunEvidence, replayPlayedHistory } from '../src/run-evidence';
import { buildPlayedRunFacts } from '../src/verdict-adapter';

const original = CRYPT_LEVELS[3].spec;
const change = (patch: { guard?: string; effects?: string }) => ({
  ...original,
  transitions: original.transitions.map(tr => tr.id === 'c4_enter_vault' ? { ...tr, ...patch } : tr),
});
const purified = change({ guard: '' });
const initial = createInitialSnapshot(purified);
const vault = stepMachine(purified, initial, 'c4_enter_vault').next;
const exit = stepMachine(purified, vault, 'c4_escape').next;
const live = [initial, vault, exit];
const oracle = { maxDepth: 32, coverage: 'complete' } as const;

describe('CryptCraft current-run evidence', () => {
  it('pauses unfinished rules and distinguishes compatible from invalidating completed edits', () => {
    expect(classifyPracticeRuleEdit(change({ guard: '(' }), live)).toBe('unfinished');
    expect(classifyPracticeRuleEdit(change({ guard: '', effects: 'silverKey =' }), live)).toBe('unfinished');
    expect(classifyPracticeRuleEdit(purified, live)).toBe('compatible');
    expect(classifyPracticeRuleEdit(change({ guard: 'false' }), live)).toBe('incompatible');
  });
  it('does not let a removed legal route prove a stale escape', () => {
    expect(replayPlayedHistory(original, live)).toBeNull();
    expect(makeRunEvidence(original, live, 'practice', oracle)).toBeNull();
  });
  it('requires identical resulting inventory, not merely the same door IDs', () => {
    const changeInventory = change({ guard: '', effects: 'silverKey = true; mirrorBroken = true' });
    expect(replayPlayedHistory(changeInventory, live)).toBeNull();
  });
  it('retains the real moves under a behaviorally equivalent guard edit', () => {
    const equivalent = change({ guard: ' ' });
    expect(replayPlayedHistory(equivalent, live)).toEqual(live);
    expect(makeRunEvidence(equivalent, live, 'practice', oracle)).toMatchObject({
      version: 1, model: equivalent, levelId: original.id, runKind: 'practice', current: exit,
    });
  });
  it('a fresh practice export does not inherit an old run or pretend to have complete coverage', () => {
    const fresh = makeRunEvidence(original, [createInitialSnapshot(original)], 'practice',
      { maxDepth: 0, coverage: 'partial' });
    expect(fresh?.steps).toEqual([]);
    expect(fresh?.current).toEqual(fresh?.initial);
    expect(fresh?.oracle.coverage).toBe('partial');
    expect(makeRunEvidence(original, [initial], 'practice', { maxDepth: 32, coverage: 'invalid' })).toBeNull();
  });
  it('does not accept invented frames or moving after leaving the dungeon', () => {
    const extended: StateMachineSpec = {
      ...purified, transitions: [...purified.transitions, { id: 'return', event: 'RETURN', from: 'exit', to: 'atrium' }],
    };
    expect(replayPlayedHistory(extended, [...live, stepMachine(extended, exit, 'return').next])).toBeNull();
    expect(replayPlayedHistory(purified, [initial, { ...vault, vars: { ...vault.vars, mirrorBroken: true }}])).toBeNull();
    expect(replayPlayedHistory(purified, [])).toBeNull();
  });
});

describe('CryptCraft verdict adapter', () => {
  const verdict = (run: unknown, maxDepth?: number) =>
    formatVerdict(buildPlayedRunFacts(JSON.stringify(run), { maxDepth, fileName: 'run.json' }));
  const fixedRun = makeRunEvidence(purified, live, 'practice', oracle)!;
  const lockedRun = makeRunEvidence(original, [initial], 'built-in', oracle)!;

  it('proves the shipped Cursed Mirror has no way out', () => {
    const result = verdict(lockedRun);
    expect(result.exitCode).toBe(1);
    expect(result.markdown).toContain('No route to any exit exists: complete search to depth');
    expect(result.markdown).toContain('Same guards, effects and rules as the shipped scenario.');
  });

  it('shows which door was opened once the room can be escaped', () => {
    const result = verdict(fixedRun);
    expect(result.exitCode).toBe(0);
    expect(result.markdown).toContain('The edit opened a way out.');
    expect(result.markdown).toContain('- `OPEN_VAULT` guard: `silverKey` → (always open)');
    expect(result.markdown).toContain('- Trap: `STEP_THROUGH_MIRROR`');
  });

  it('ignores what the file says about its own search', () => {
    const boast = { ...lockedRun, oracle: { maxDepth: 32, coverage: 'complete', escape: true } };
    expect(verdict(boast).exitCode).toBe(1);
    expect(verdict({ ...lockedRun, oracle: { maxDepth: 1e9 } }).markdown).toContain('--depth 32');
    expect(verdict(fixedRun, 0).exitCode).toBe(2);
  });

  it('rejects a run in which any recorded value was changed (Property 6)', () => {
    const frames = [fixedRun.initial, ...fixedRun.steps];
    fc.assert(fc.property(
      fc.nat(frames.length - 1),
      fc.constantFrom('nodeId', 'step', 'lastEvent', 'lastTransitionId', 'vars'),
      fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
      (index, field, value) => {
        const frame = frames[index];
        const changed = field === 'vars'
          ? { ...frame, vars: { ...frame.vars, silverKey: value } }
          : { ...frame, [field]: value };
        if (JSON.stringify(changed) === JSON.stringify(frame)) return;
        const tampered = frames.map((f, i) => (i === index ? changed : f));
        const result = verdict({ ...fixedRun, initial: tampered[0], steps: tampered.slice(1) });
        expect(result).toEqual({
          exitCode: 3, format: 'played-run', markdown: 'Input rejected: One or more frames do not match the recorded spec.\n',
        });
      }
    ));
  });

  it.each([
    ['another format', { ...fixedRun, format: 'something-else' }, 'format field'],
    ['a newer version', { ...fixedRun, version: 2 }, 'Only version 1'],
    ['no room', { ...fixedRun, model: undefined }, 'Spec JSON must be an object'],
    ['no steps', { ...fixedRun, steps: 'none' }, 'do not match'],
    ['nothing', null, 'format field'],
  ])('rejects %s', (_, run, reason) => {
    const result = verdict(run);
    expect(result.exitCode).toBe(3);
    expect(result.markdown).toContain(reason);
  });
});
