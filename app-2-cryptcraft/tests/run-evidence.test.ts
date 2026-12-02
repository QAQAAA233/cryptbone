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

describe('CryptCraft Verdict Adapter', () => {
  it('valid Played_Run has stepCount, finalNode, goalLabel and report', () => {
    const evidence = makeRunEvidence(purified, live, 'practice', oracle);
    if (!evidence) throw new Error('makeRunEvidence failed');
    
    const json = JSON.stringify(evidence);
    const facts = buildPlayedRunFacts(json, { fileName: 'run-1.json' });
    
    expect(facts.format).toBe('played-run');
    expect('rejection' in facts).toBe(false);
    if (!('rejection' in facts)) {
      expect(facts).toHaveProperty('stepCount');
      expect(facts).toHaveProperty('finalNode');
      expect(facts).toHaveProperty('goalLabel');
      expect(facts).toHaveProperty('report');
    }
  });

  it('wrong format returns a rejection naming the failed field', () => {
    const json = JSON.stringify({ format: 'unknown', version: 1 });
    const facts = buildPlayedRunFacts(json, { fileName: 'bad.json' });
    expect(facts.format).toBe('unknown');
    expect('rejection' in facts).toBe(true);
    if ('rejection' in facts) {
      expect(facts.rejection).toContain('format');
    }
  });

  it('replayPlayedHistory returning null returns a rejection', () => {
    const evidence = makeRunEvidence(original, live, 'practice', oracle);
    if (evidence === null) {
      // This is expected to fail replay; construct manually
      const badEvidence = {
        format: 'cryptcraft.played-run' as const,
        version: 1,
        levelId: original.id,
        runKind: 'practice' as const,
        oracle,
        model: original,
        initial,
        steps: [vault], // vault doesn't follow initial in original
      };
      const json = JSON.stringify(badEvidence);
      const facts = buildPlayedRunFacts(json, { fileName: 'bad-replay.json' });
      expect(facts.format).toBe('played-run');
      expect('rejection' in facts).toBe(true);
      if ('rejection' in facts) {
        expect(facts.rejection).toContain('do not match');
      }
    }
  });

  it('unknown format returns the unrecognised format rejection', () => {
    const json = JSON.stringify({ random: 'data' });
    const facts = buildPlayedRunFacts(json, { fileName: 'unknown.json' });
    expect(facts.format).toBe('unknown');
    expect('rejection' in facts).toBe(true);
    if ('rejection' in facts) {
      expect(facts.rejection).toContain('format');
    }
  });

  it('buildPlayedRunFacts on a valid Played_Run followed by formatVerdict returns exitCode 0 when shortestGoalTrace is non-null', () => {
    const evidence = makeRunEvidence(purified, live, 'practice', oracle);
    if (!evidence) throw new Error('makeRunEvidence failed');
    
    const json = JSON.stringify(evidence);
    const facts = buildPlayedRunFacts(json, { maxDepth: 32, fileName: 'run-1.json' });
    const verdict = formatVerdict(facts);
    
    expect(verdict.exitCode).toBe(0);
    expect(verdict.markdown).toContain('ESCAPE PROVEN');
  });

  it('buildPlayedRunFacts on a Played_Run with failed replay returns exitCode 3', () => {
    const badEvidence = {
      format: 'cryptcraft.played-run' as const,
      version: 1,
      levelId: original.id,
      runKind: 'practice' as const,
      oracle,
      model: original,
      initial,
      steps: [vault], // vault doesn't follow initial in original
    };
    const json = JSON.stringify(badEvidence);
    const facts = buildPlayedRunFacts(json, { fileName: 'bad-replay.json' });
    const verdict = formatVerdict(facts);
    
    expect(verdict.exitCode).toBe(3);
  });
});
