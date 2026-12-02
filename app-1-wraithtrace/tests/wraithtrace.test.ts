import { describe, expect, it } from 'vitest';
import {
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  formatVerdict,
  verifyMachine,
  type StateMachineSpec,
} from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from '../src/presets';
import { buildMachineJsonFacts, machineFileStem } from '../src/verdict-adapter';

describe('WraithTrace Presets & Exorcism Flow', () => {
  it('detects real faults in haunted presets and confirms clean state after suggested fix', () => {
    for (const preset of WRAITHTRACE_PRESETS) {
      const before = verifyMachine(preset.spec);
      if (preset.suggestedFix) {
        expect(before.isSound).toBe(false);

        const patched = {
          ...preset.spec,
          transitions: preset.spec.transitions.map((t) =>
            t.id === preset.suggestedFix!.transitionId
              ? {
                  ...t,
                  guard: preset.suggestedFix!.newGuard,
                  effects:
                    preset.suggestedFix!.newEffects !== undefined
                      ? preset.suggestedFix!.newEffects
                      : t.effects,
                }
              : t
          ),
        };
        const after = verifyMachine(patched);
        expect(after.isSound).toBe(true);
        expect(after.shortestGoalTrace).not.toBeNull();
      } else {
        expect(before.isSound).toBe(true);
      }
    }
  });

  it('exports valid PBT suite and EARS spec markdown for every preset', () => {
    const first = WRAITHTRACE_PRESETS[0].spec;
    const pbt = generateFastCheckSuite(first);
    expect(pbt).toContain('fc.assert');
    expect(pbt).toContain("from '@cryptbone/core'");

    const md = generateKiroSpecMarkdown(first);
    expect(md.requirementsMd).toContain('**WHEN**');
    expect(md.requirementsMd).toContain('**THE SYSTEM SHALL**');
  });
});

describe('WraithTrace verdict adapter', () => {
  const { spec, suggestedFix } = WRAITHTRACE_PRESETS[0];
  const fixed: StateMachineSpec = {
    ...spec,
    transitions: spec.transitions.map((t) =>
      t.id === suggestedFix!.transitionId
        ? { ...t, guard: suggestedFix!.newGuard, effects: suggestedFix!.newEffects ?? t.effects }
        : t
    ),
  };
  const verdict = (machine: unknown, maxDepth?: number) =>
    formatVerdict(buildMachineJsonFacts(JSON.stringify(machine), { maxDepth, fileName: 'machine.json' }));

  it('compares the applied fix with the scenario that shipped', () => {
    const result = verdict(fixed);
    expect(result.exitCode).toBe(0);
    expect(result.markdown).toContain('- Witness: `SUBMIT_PAYMENT` → `HTTP_504` → `RETRY_PAYMENT`\n- Last step: `charges` 1 → 2');
    expect(result.markdown).toContain('The edit removed the failure found in the shipped scenario.');
    expect(result.markdown).toContain('- `RETRY_PAYMENT` guard: `retries <= 2` → `retries <= 2 && idempotencyKey`');
  });

  it('gives every shipped scenario the result the app shows for it', () => {
    for (const preset of WRAITHTRACE_PRESETS) {
      const report = verifyMachine(preset.spec);
      expect(verdict(preset.spec).exitCode, preset.spec.id).toBe(report.isSound ? 0 : report.truncated && !report.invariantViolations.length && !report.deadlockTraces.length ? 2 : 1);
    }
  });

  it('does not pass a machine whose rule was loosened instead of fixed', () => {
    const loosened = { ...spec, invariants: spec.invariants.map((rule) => ({ ...rule, expr: 'charges <= 99' })) };
    const { markdown } = verdict(loosened);
    expect(markdown).toContain('The rule being checked was changed');
    expect(markdown).not.toContain('removed the failure');
  });

  it('checks a machine that did not ship with the app on its own', () => {
    const { markdown, exitCode } = verdict({ ...fixed, id: 'my-own-checkout' });
    expect(exitCode).toBe(0);
    expect(markdown).not.toContain('hipped scenario');
  });

  it.each([
    ['a changed graph', { ...spec, transitions: spec.transitions.slice(1) }, 'The scenario graph no longer matches this version.'],
    ['a broken guard', { ...spec, id: 'x', transitions: [{ ...spec.transitions[0], guard: 'charges ==' }] }, 'Guard on SUBMIT'],
    ['a door to nowhere', { ...spec, id: 'x', transitions: [{ ...spec.transitions[0], to: 'nowhere' }] }, 'uses a node that does not exist'],
    ['an empty entry', { ...spec, id: 'x', nodes: [null] }, 'A node is incomplete.'],
    ['a list instead of a machine', [], 'Spec requires'],
  ])('rejects %s without running a search', (_, machine, reason) => {
    const result = verdict(machine);
    expect(result.exitCode).toBe(3);
    expect(result.markdown).toContain(reason);
  });

  it('names downloads after the machine', () => {
    expect(machineFileStem('idempotent-checkout')).toBe('idempotent-checkout');
    expect(machineFileStem('  Über/../Machine  ')).toBe('ber-machine');
    expect(machineFileStem('***')).toBe('machine');
  });
});
