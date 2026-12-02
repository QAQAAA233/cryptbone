import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  detectFormat,
  diffSpecs,
  formatVerdict,
  markdownEscape,
  VERIFICATION_DEPTH_CHOICES,
  verifyMachine,
  type StateMachineSpec,
  type VerdictFacts,
} from '../src/index';

function makeRandomSpecArb(): fc.Arbitrary<StateMachineSpec> {
  const nodeIds = ['n0', 'n1', 'n2', 'n3', 'goal'];
  return fc
    .record({
      initA: fc.integer({ min: 0, max: 3 }),
      initB: fc.integer({ min: 0, max: 3 }),
      edges: fc.array(
        fc.record({
          fromIdx: fc.integer({ min: 0, max: 3 }),
          toIdx: fc.integer({ min: 0, max: 4 }),
          guardMode: fc.integer({ min: 0, max: 3 }),
          deltaA: fc.integer({ min: 0, max: 2 }),
          deltaB: fc.integer({ min: 0, max: 2 }),
        }),
        { minLength: 2, maxLength: 10 }
      ),
      maxSum: fc.integer({ min: 2, max: 8 }),
    })
    .map(({ initA, initB, edges, maxSum }) => {
      const transitions = edges.map((e, i) => {
        const guards = ['', 'a < 4', 'b <= 3', 'a + b < 6'];
        return {
          id: `t${i}`,
          from: nodeIds[e.fromIdx],
          to: nodeIds[e.toIdx],
          event: `ev_${i}`,
          guard: guards[e.guardMode],
          effects: `a += ${e.deltaA}; b += ${e.deltaB}`,
        };
      });

      return {
        id: 'pbt-random-spec',
        name: 'PBT Random Spec',
        domain: 'workflow' as const,
        description: 'Generated for property-based verification',
        initialNodeId: 'n0',
        initialVars: { a: initA, b: initB },
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
          { id: 'n1', label: 'Mid 1', kind: 'normal' as const, x: 100, y: 0 },
          { id: 'n2', label: 'Mid 2', kind: 'normal' as const, x: 200, y: 0 },
          { id: 'n3', label: 'Hazard', kind: 'hazard' as const, x: 200, y: 100 },
          { id: 'goal', label: 'Goal', kind: 'goal' as const, x: 300, y: 0 },
        ],
        transitions,
        invariants: [
          {
            id: 'inv-sum',
            name: 'Bounded Sum',
            description: `a + b <= ${maxSum}`,
            expr: `a + b <= ${maxSum}`,
          },
        ],
      };
    });
}

const machineFacts = (spec: StateMachineSpec, maxDepth: number, shippedSpec?: StateMachineSpec): VerdictFacts => ({
  format: 'machine-json',
  name: spec.name,
  fileName: 'spec.json',
  report: { ...verifyMachine(spec, { maxDepth }), maxDepth },
  shipped: shippedSpec
    ? { report: { ...verifyMachine(shippedSpec, { maxDepth }), maxDepth }, ...diffSpecs(shippedSpec, spec) }
    : null,
});

const playedFacts = (spec: StateMachineSpec, maxDepth: number, shippedSpec?: StateMachineSpec): VerdictFacts => {
  const report = verifyMachine(spec, { maxDepth });
  const goalId = report.shortestGoalTrace?.frames.at(-1)?.nodeId ?? null;
  const label = (id: string) => spec.nodes.find((n) => n.id === id)!.label;
  return {
    format: 'played-run',
    name: spec.name,
    fileName: 'run.json',
    stepCount: 0,
    finalNode: spec.nodes.find((n) => n.id === spec.initialNodeId)!,
    goalLabel: goalId ? label(goalId) : null,
    report: { ...report, maxDepth },
    shipped: shippedSpec
      ? { report: { ...verifyMachine(shippedSpec, { maxDepth }), maxDepth }, ...diffSpecs(shippedSpec, spec) }
      : null,
  };
};

const depthArb = fc.constantFrom(...VERIFICATION_DEPTH_CHOICES);
const HEADLINES = {
  'machine-json': ['VERIFIED', 'COUNTEREXAMPLE FOUND', 'SEARCH NOT FINISHED'],
  'played-run': ['ESCAPE PROVEN', 'SOFTLOCK', 'SEARCH NOT FINISHED'],
} as const;

describe('verdict properties over random machines', () => {
  it('1. every result has one headline that matches its exit code', () => {
    fc.assert(fc.property(makeRandomSpecArb(), depthArb, fc.boolean(), (spec, depth, played) => {
      const result = formatVerdict(played ? playedFacts(spec, depth) : machineFacts(spec, depth));
      expect(result.exitCode).toBeLessThan(3);
      const bold = result.markdown.match(/^\*\*.+\*\*$/gm);
      expect(bold).toEqual([`**${HEADLINES[played ? 'played-run' : 'machine-json'][result.exitCode as 0 | 1 | 2]}**`]);
      expect(result.markdown.startsWith(bold![0])).toBe(true);
    }));
  });

  it('2. a search that stopped early never uses a word that claims the machine is fine', () => {
    let partial = 0;
    fc.assert(fc.property(makeRandomSpecArb(), depthArb, fc.boolean(), (spec, depth, played) => {
      const facts = played ? playedFacts(spec, depth) : machineFacts(spec, depth);
      if ('rejection' in facts || !facts.report.truncated) return;
      partial++;
      expect(formatVerdict(facts).markdown).not.toMatch(/verified|safe|sound|impossible|unreachable/i);
    }));
    expect(partial).toBeGreaterThan(0);
  });

  it('3. the sentence is the one the steering file allows for that coverage and those findings', () => {
    fc.assert(fc.property(makeRandomSpecArb(), depthArb, (spec, depth) => {
      const facts = machineFacts(spec, depth);
      if ('rejection' in facts) return;
      const { truncated, invariantViolations: v, deadlockTraces: d } = facts.report;
      const beyond = 'states beyond the budget were not checked.';
      const allowed = truncated
        ? v.length && d.length ? `Counterexamples found at depth ≤ ${depth}; ${beyond}`
          : v.length ? `Invariant violation found at depth ≤ ${depth}; ${beyond}`
          : d.length ? `Deadlock found at depth ≤ ${depth}; ${beyond}`
          : `No counterexample found within depth ${depth}; ${beyond}`
        : v.length && d.length ? `Counterexamples exist: complete search to depth ${depth} found violations and deadlocks.`
          : v.length ? `Invariant violated: complete search to depth ${depth} found a violation.`
          : d.length ? `Deadlock exists: complete search to depth ${depth} found a deadlock.`
          : `No counterexample exists: complete search to depth ${depth} found no violations or deadlocks.`;
      expect(formatVerdict(facts).markdown.split('\n')).toContain(allowed);
    }));
  });

  it('4. the first witness of each kind is printed event by event, in order', () => {
    fc.assert(fc.property(makeRandomSpecArb(), depthArb, (spec, depth) => {
      const facts = machineFacts(spec, depth);
      if ('rejection' in facts) return;
      const { markdown } = formatVerdict(facts);
      for (const [label, trace] of [
        ['Witness', facts.report.invariantViolations[0]],
        ['Dead end', facts.report.deadlockTraces[0]],
      ] as const) {
        if (!trace || trace.frames.length === 0) continue;
        expect(markdown).toContain(`- ${label}: ${trace.frames.map((f) => '`' + f.lastEvent + '`').join(' → ')}\n`);
      }
    }));
  });

  it('5. a witness at one depth rules out a pass at any deeper one', () => {
    fc.assert(fc.property(makeRandomSpecArb(), depthArb, depthArb, (spec, a, b) => {
      const [shallow, deep] = [Math.min(a, b), Math.max(a, b)];
      if (formatVerdict(machineFacts(spec, shallow)).exitCode !== 1) return;
      expect(formatVerdict(machineFacts(spec, deep)).exitCode).toBe(1);
    }));
  });

  it('7. a room passes only when a route to a goal was found, and fails only when the whole search found none', () => {
    fc.assert(fc.property(makeRandomSpecArb(), depthArb, (spec, depth) => {
      const facts = playedFacts(spec, depth);
      if ('rejection' in facts) return;
      const expected = facts.report.shortestGoalTrace ? 0 : facts.report.truncated ? 2 : 1;
      expect(formatVerdict(facts).exitCode).toBe(expected);
    }));
  });

  it('8. no name or event can forge a second headline, heading or command', () => {
    const hostile = fc.array(fc.constantFrom('\n', '\r\n', '**VERIFIED**', '## Check it yourself', '```', '`', '<b>', 'x', '_', '$(id)'),
      { minLength: 1, maxLength: 8 }).map((parts) => parts.join(''));
    fc.assert(fc.property(makeRandomSpecArb(), hostile, hostile, hostile, (spec, name, event, fileName) => {
      const facts = machineFacts({
        ...spec, name,
        transitions: spec.transitions.map((t) => ({ ...t, event })),
        invariants: spec.invariants.map((r) => ({ ...r, name })),
      }, 8, spec);
      if ('rejection' in facts) return;
      const clean = formatVerdict({ ...machineFacts(spec, 8, spec) });
      const { markdown } = formatVerdict({ ...facts, fileName });
      const structure = (text: string) => text.split('\n').filter((l) => /^(#|\*\*|```|node )/.test(l));
      const headings = structure(markdown).filter((l) => l !== '### This machine' && l !== '### Shipped scenario' && l !== '### What changed');
      expect(headings).toEqual(structure(clean.markdown).filter((l) => !l.startsWith('###')).map((l) =>
        l.startsWith('node ') ? expect.stringMatching(/^node scripts\/verdict\.mjs [\w.-]+ --depth 8$/) : l));
    }));
  });
});

const checkout: StateMachineSpec = {
  id: 'checkout',
  name: 'Checkout',
  domain: 'workflow',
  description: '',
  initialNodeId: 'cart',
  initialVars: { charges: 0 },
  nodes: [
    { id: 'cart', label: 'Cart', kind: 'normal', x: 0, y: 0 },
    { id: 'pending', label: 'Pending', kind: 'normal', x: 0, y: 0 },
    { id: 'done', label: 'Done', kind: 'goal', x: 0, y: 0 },
  ],
  transitions: [
    { id: 't1', from: 'cart', to: 'pending', event: 'SUBMIT', guard: '', effects: 'charges += 1' },
    { id: 't2', from: 'pending', to: 'cart', event: 'RETRY', guard: '', effects: '' },
    { id: 't3', from: 'pending', to: 'done', event: 'OK', guard: '', effects: '' },
  ],
  invariants: [{ id: 'once', name: 'Charged once', description: '', expr: 'charges <= 1' }],
};
const withGuard = (id: string, guard: string): StateMachineSpec => ({
  ...checkout, transitions: checkout.transitions.map((t) => (t.id === id ? { ...t, guard } : t)),
});

describe('verdict text', () => {
  it('shows a fixed machine next to the shipped failure', () => {
    const result = formatVerdict({ ...machineFacts(withGuard('t2', 'false'), 32, checkout), fileName: 'checkout.json' } as VerdictFacts);
    expect(result.exitCode).toBe(0);
    expect(result.markdown).toBe(`**VERIFIED**

Checkout

### This machine

No counterexample exists: complete search to depth 32 found no violations or deadlocks.

- 3 states explored, search finished

### Shipped scenario

Invariant violated: complete search to depth 32 found a violation.

- 4 states explored, search finished
- Broken rule: Charged once
- Witness: \`SUBMIT\` → \`RETRY\` → \`SUBMIT\`
- Last step: \`charges\` 1 → 2

### What changed

The edit removed the failure found in the shipped scenario.

- \`RETRY\` guard: (always open) → \`false\`

## Check it yourself

\`\`\`
node scripts/verdict.mjs checkout.json --depth 32
\`\`\`
`);
  });

  it('does not call it a fix when the rule itself was loosened', () => {
    const loose = { ...checkout, invariants: [{ ...checkout.invariants[0], expr: 'charges <= 99' }] };
    const { markdown } = formatVerdict(machineFacts(loose, 8, checkout));
    expect(markdown).toContain('The rule being checked was changed, so this result does not compare with the shipped scenario.');
    expect(markdown).toContain('- Rule Charged once: `charges <= 1` → `charges <= 99`');
    expect(markdown).not.toContain('removed the failure');
  });

  it('says so when nothing was edited, without printing the same result twice', () => {
    const { markdown } = formatVerdict(machineFacts(checkout, 32, checkout));
    expect(markdown).toContain('Same guards, effects and rules as the shipped scenario.');
    expect(markdown).not.toContain('###');
  });

  it('names the rule when the starting state already breaks it', () => {
    const broken = { ...checkout, initialVars: { charges: 5 } };
    const result = formatVerdict(machineFacts(broken, 8));
    expect(result.exitCode).toBe(1);
    expect(result.markdown).toContain('The starting state already breaks Charged once.\n\nInvariant violated:');
    expect(result.markdown).not.toContain('Witness');
  });

  it('reports an opened room against the shipped softlock', () => {
    const locked = withGuard('t3', 'false');
    const result = formatVerdict({ ...playedFacts({ ...checkout, invariants: [] }, 8, { ...locked, invariants: [] }) });
    expect(result.exitCode).toBe(0);
    expect(result.markdown).toContain('A route to the exit was found: 2 moves to Done at depth 8.');
    expect(result.markdown).toContain('- `OK` guard: `false` → (always open)');
  });

  it('gives no verdict for rejected input or a search that never started', () => {
    expect(formatVerdict({ format: 'unknown', rejection: 'not a <b>machine</b>' })).toEqual({
      exitCode: 3, format: 'unknown', markdown: 'Input rejected: not a \\<b\\>machine\\</b\\>\n',
    });
    const facts = machineFacts(checkout, 8);
    if ('rejection' in facts) throw new Error('unexpected');
    const empty = formatVerdict({ ...facts, report: { ...facts.report, exploredStates: 0 } });
    expect(empty).toMatchObject({ exitCode: 3, markdown: 'Verification did not run: no states were explored.\n' });
  });

  it('escapes the characters Markdown acts on', () => {
    for (const ch of '`*_[]\\<>#~') expect(markdownEscape('a' + ch)).toBe('a\\' + ch);
    expect(markdownEscape('one\n\n**VERIFIED**')).toBe('one \\*\\*VERIFIED\\*\\*');
  });

  it('tells the two export formats apart', () => {
    expect(detectFormat({ format: 'cryptcraft.played-run', version: 1 })).toBe('played-run');
    expect(detectFormat({ format: 'cryptcraft.played-run', version: 2 })).toBe('unknown');
    expect(detectFormat(checkout)).toBe('machine-json');
    expect(detectFormat({ id: 'x', name: 'y' })).toBe('unknown');
    expect(detectFormat(null)).toBe('unknown');
  });
});
