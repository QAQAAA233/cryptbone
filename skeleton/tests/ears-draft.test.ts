import { describe, expect, it } from 'vitest';
import { generateKiroSpecMarkdown, verifyMachine } from '@cryptbone/core';
import { SPECTERFLOW_PRESETS } from '../../app-1-specterflow/src/presets.ts';

describe('EARS export is a machine draft, not a verified or Kiro execution receipt', () => {
  it.each([
    ['Idempotent Checkout Retry', false, 1],
    ['Verified Connection Lifecycle', true, 0],
  ] as const)('keeps verification pending for %s', (name, isSound, violationCount) => {
    const spec = SPECTERFLOW_PRESETS.find((preset) => preset.spec.name === name)!.spec;
    const result = verifyMachine(spec);
    expect(result.isSound).toBe(isSound);
    expect(result.invariantViolations).toHaveLength(violationCount);

    const draft = generateKiroSpecMarkdown(spec);
    expect(draft.requirementsMd).toContain('## Safety Invariants (EARS)');
    expect(draft.designMd).toContain(spec.initialNodeId);
    expect(draft.tasksMd).toContain('no checks were run by this export');
    expect(draft.tasksMd).toContain('- [ ] Run `verifyMachine`');
    expect(draft.tasksMd).toContain('violations, deadlocks, and search limits');
    expect(draft.tasksMd).toContain('- [ ] Export and run `fast-check`');
    expect(draft.tasksMd.split('\n').filter((line) => line.startsWith('- [x]')))
      .toEqual([`- [x] Record supplied state graph (${spec.nodes.length} nodes, ${spec.transitions.length} transitions)`]);
  });
});
