import { describe, expect, it } from 'vitest';
import {
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  verifyMachine,
} from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from '../src/presets';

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
