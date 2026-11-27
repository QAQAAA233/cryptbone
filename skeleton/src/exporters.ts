import type { StateMachineSpec } from './types.ts';
import { DEFAULT_VERIFICATION_DEPTH } from './engine.ts';

export function generateFastCheckSuite(
  spec: StateMachineSpec,
  maxDepth = DEFAULT_VERIFICATION_DEPTH,
): string {
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0) {
    throw new RangeError('Search moves must be a non-negative integer.');
  }
  const serialized = JSON.stringify(spec, null, 2);
  return `import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  createInitialSnapshot,
  deserializeSpec,
  getAvailableTransitions,
  getVerificationCoverage,
  stepMachine,
  verifyMachine,
} from '@cryptbone/core';

const SPEC = deserializeSpec(${JSON.stringify(serialized)});
const MAX_SEARCH_MOVES = ${maxDepth};

describe('${spec.name.replace(/'/g, "\\'")} — Property-Based Verification', () => {
  it('completed model check finds no invariant violations or deadlocks', () => {
    const report = verifyMachine(SPEC, { maxDepth: MAX_SEARCH_MOVES });
    expect(report.invariantViolations, 'Counterexample: a safety invariant was violated.').toHaveLength(0);
    expect(report.deadlockTraces, 'Counterexample: a deadlock was reached.').toHaveLength(0);
    const coverage = getVerificationCoverage(report);
    expect(coverage, 'Incomplete model check: search limit or unverified model. A truncated search is not a pass.').toBe('complete');
  });

  it('200 sampled paths of up to 24 moves preserve safety invariants', () => {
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

  const tasksMd = `# Tasks — ${spec.name}\n\n> Draft from the supplied state machine; no checks were run by this export.\n\n- [x] Record supplied state graph (${spec.nodes.length} nodes, ${spec.transitions.length} transitions)\n- [ ] Run \`verifyMachine\` for ${spec.invariants.length} safety invariants and record violations, deadlocks, and search limits\n- [ ] Export and run \`fast-check\` property-based test suite\n`;

  return { requirementsMd, designMd, tasksMd };
}
