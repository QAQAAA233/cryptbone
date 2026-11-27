import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, stepMachine, type StateMachineSpec } from '@cryptbone/core';
import { CRYPT_LEVELS } from '../src/levels';
import { classifyPracticeRuleEdit, makeRunEvidence, replayPlayedHistory } from '../src/run-evidence';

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
