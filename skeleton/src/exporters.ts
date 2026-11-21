import type { StateMachineSpec } from './types.ts';

export function generateFastCheckSuite(spec: StateMachineSpec): string {
  const serialized = JSON.stringify(spec, null, 2);
  return `import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  createInitialSnapshot,
  deserializeSpec,
  getAvailableTransitions,
  stepMachine,
  verifyMachine,
} from '@cryptbone/core';

const SPEC = deserializeSpec(${JSON.stringify(serialized)});

describe('${spec.name.replace(/'/g, "\\'")} — Property-Based Verification', () => {
  it('model checker confirms zero invariant violations and zero deadlocks', () => {
    const report = verifyMachine(SPEC);
    expect(report.invariantViolations).toHaveLength(0);
    expect(report.deadlockTraces).toHaveLength(0);
  });

  it('every arbitrary finite execution path preserves all safety invariants', () => {
    fc.assert(
      fc.property(fc.array(fc.nat({ max: 20 }), { minLength: 1, maxLength: 24 }), (choices) => {
        let snap = createInitialSnapshot(SPEC);
        for (const pick of choices) {
          const enabled = getAvailableTransitions(SPEC, snap);
          if (enabled.length === 0) break;
          const tr = enabled[pick % enabled.length];
          const { next, violatedInvariant } = stepMachine(SPEC, snap, tr.id);
          expect(violatedInvariant).toBeNull();
          snap = next;
        }
      }),
      { numRuns: 200 }
    );
  });
});
`;
}

export function generateKiroSpecMarkdown(spec: StateMachineSpec): {
  requirementsMd: string;
  designMd: string;
  tasksMd: string;
} {
  const reqInvariants = spec.invariants
    .map(
      (inv, idx) =>
        `### Requirement ${idx + 1}: ${inv.name}\n` +
        `- **WHEN** the system executes any enabled transition in \`${spec.name}\`, **THE SYSTEM SHALL** maintain invariant \`${inv.expr}\` (${inv.description}).`
    )
    .join('\n\n');

  const reqTransitions = spec.transitions
    .map(
      (tr, idx) =>
        `- **TR-${idx + 1}** (\`${tr.event}\`): WHEN state is \`${tr.from}\`${
          tr.guard ? ` AND \`${tr.guard}\`` : ''
        }, transition to \`${tr.to}\`${tr.effects ? ` applying \`${tr.effects}\`` : ''}.`
    )
    .join('\n');

  const requirementsMd = `# Requirements — ${spec.name}\n\n${spec.description}\n\n## Safety Invariants (EARS)\n\n${reqInvariants}\n\n## Transition Rules\n\n${reqTransitions}\n`;

  const designMd = `# Design — ${spec.name}\n\n- **Domain**: \`${spec.domain}\`\n- **Initial State**: \`${spec.initialNodeId}\`\n- **Initial Variables**: \`${JSON.stringify(spec.initialVars)}\`\n- **Nodes (${spec.nodes.length})**: ${spec.nodes
    .map((n) => `\`${n.id}\` (${n.kind})`)
    .join(', ')}\n`;

  const tasksMd = `# Tasks — ${spec.name}\n\n- [x] Define state graph (${spec.nodes.length} nodes, ${spec.transitions.length} transitions)\n- [x] Verify ${spec.invariants.length} safety invariants via \`verifyMachine\`\n- [ ] Export and run \`fast-check\` property-based test suite\n`;

  return { requirementsMd, designMd, tasksMd };
}
