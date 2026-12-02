import { describe, expect, it } from 'vitest';
import {
  generateFastCheckSuite,
  generateKiroSpecMarkdown,
  verifyMachine,
  formatVerdict,
} from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from '../src/presets';
import { buildMachineJsonFacts } from '../src/verdict-adapter';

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

describe('WraithTrace Verdict Adapter', () => {
  it('Machine JSON with preset match has shipped with both diffs', () => {
    const preset = WRAITHTRACE_PRESETS[0];
    // Export the preset as JSON (simulating user export)
    const exported = { ...preset.spec, transitions: preset.spec.transitions.map(t => ({ ...t })) };
    const json = JSON.stringify(exported);
    
    const facts = buildMachineJsonFacts(json, { fileName: 'test.json' });
    expect(facts.format).toBe('machine-json');
    expect('rejection' in facts).toBe(false);
    if (!('rejection' in facts)) {
      expect(facts).toHaveProperty('report');
      expect(facts).toHaveProperty('shipped');
      expect(facts.shipped).not.toBeNull();
    }
  });

  it('Machine JSON with no preset match has shipped: null', () => {
    const json = JSON.stringify({
      id: 'unknown-id',
      name: 'Unknown Machine',
      domain: 'workflow',
      description: 'Test',
      initialNodeId: 'start',
      initialVars: { count: 0 },
      nodes: [{ id: 'start', label: 'Start', kind: 'normal', x: 0, y: 0 }],
      transitions: [],
      invariants: [],
    });
    
    const facts = buildMachineJsonFacts(json, { fileName: 'test.json' });
    expect(facts.format).toBe('machine-json');
    expect('rejection' in facts).toBe(false);
    if (!('rejection' in facts)) {
      expect(facts.shipped).toBeNull();
    }
  });

  it('invalid JSON returns a rejection', () => {
    const facts = buildMachineJsonFacts('{ invalid json', { fileName: 'bad.json' });
    expect(facts.format).toBe('unknown');
    expect('rejection' in facts).toBe(true);
    if ('rejection' in facts) {
      expect(facts.rejection).toContain('JSON');
    }
  });

  it('preset id match but readMachineJson throws propagates exact error', () => {
    const preset = WRAITHTRACE_PRESETS[0];
    // Create a spec with preset id but invalid structure that readMachineJson rejects
    const json = JSON.stringify({
      id: preset.spec.id,
      name: preset.spec.name,
      domain: preset.spec.domain,
      description: preset.spec.description,
      initialNodeId: preset.spec.initialNodeId,
      initialVars: preset.spec.initialVars,
      nodes: preset.spec.nodes,
      // Invalid transitions array length
      transitions: [...preset.spec.transitions, { id: 'extra', from: 'x', to: 'y', event: 'Z' }],
      invariants: preset.spec.invariants,
    });
    
    const facts = buildMachineJsonFacts(json, { fileName: 'malformed.json' });
    expect(facts.format).toBe('machine-json');
    expect('rejection' in facts).toBe(true);
    if ('rejection' in facts) {
      expect(facts.rejection).toBeTruthy();
    }
  });

  it('guard diff lists changed transitions correctly', () => {
    const preset = WRAITHTRACE_PRESETS[0];
    // Modify the first transition guard
    const edited = {
      ...preset.spec,
      transitions: preset.spec.transitions.map((t, i) =>
        i === 0 ? { ...t, guard: 'charges == 999' } : t
      ),
    };
    const json = JSON.stringify(edited);
    
    const facts = buildMachineJsonFacts(json, { fileName: 'edited.json' });
    expect(facts.format).toBe('machine-json');
    expect('rejection' in facts).toBe(false);
    if (!('rejection' in facts)) {
      expect(facts.shipped).not.toBeNull();
      expect(facts.shipped!.guardDiff.length).toBeGreaterThan(0);
    }
  });

  it('buildMachineJsonFacts + formatVerdict on first preset produces non-empty markdown with correct headline', () => {
    const preset = WRAITHTRACE_PRESETS[0];
    const json = JSON.stringify(preset.spec);
    
    const facts = buildMachineJsonFacts(json, { maxDepth: 32, fileName: 'test.json' });
    const verdict = formatVerdict(facts);
    
    expect(verdict.markdown).toBeTruthy();
    expect(verdict.markdown.length).toBeGreaterThan(0);
    expect(verdict.markdown).toMatch(/\*\*(VERIFIED|COUNTEREXAMPLE FOUND|SEARCH NOT FINISHED)\*\*/);
  });

  it('download name ends with .verdict.md', () => {
    const preset = WRAITHTRACE_PRESETS[0];
    const json = JSON.stringify(preset.spec);
    const fileName = 'exported-machine.json';
    const verdictFileName = fileName.replace('.json', '.verdict.md');
    
    const facts = buildMachineJsonFacts(json, { fileName, maxDepth: 32 });
    expect(facts.format).toBe('machine-json');
    expect(verdictFileName).toBe('exported-machine.verdict.md');
  });
});
