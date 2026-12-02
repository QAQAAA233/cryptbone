import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  createInitialSnapshot,
  deserializeSpec,
  detectFormat,
  formatVerdict,
  getVerificationCoverage,
  markdownEscape,
  replayTrace,
  serializeSpec,
  verifyMachine,
  type CausalTrace,
  type StateMachineSpec,
  type VarMap,
  type VerificationReport,
  type VerdictFacts,
} from '../src/index';

const VERIFICATION_DEPTH_CHOICES = [0, 2, 8, 32, 64];

const varNameArb = fc.constantFrom('a', 'b', 'c', 'retries', 'hasKey', 'charges');
const intArb = fc.integer({ min: -50, max: 50 });

const envArb: fc.Arbitrary<VarMap> = fc.record({
  a: intArb,
  b: intArb,
  c: intArb,
  retries: fc.integer({ min: 0, max: 10 }),
  hasKey: fc.boolean(),
  charges: fc.integer({ min: 0, max: 5 }),
});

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

function makeBfsFactsFromSpec(
  spec: StateMachineSpec,
  maxDepth: number
): VerdictFacts {
  const report = verifyMachine(spec, { maxDepth });
  return {
    format: 'machine-json',
    bfsPair: {
      exported: { ...report, maxDepth },
      guardDiff: [],
      ruleDiff: [],
    },
    playedRun: null,
    rejectionReason: null,
    specId: spec.id,
    specName: spec.name,
    fileName: 'spec.json',
  };
}

describe('@cryptbone/core Verdict Tests', () => {
  describe('Property 1: Output contract', () => {
    it('for any VerdictFacts, exitCode is in {0,1,2,3} and markdown is non-empty', () => {
      fc.assert(
        fc.property(makeRandomSpecArb(), fc.constantFrom(...VERIFICATION_DEPTH_CHOICES), (spec, depth) => {
          const facts = makeBfsFactsFromSpec(spec, depth);
          const result = formatVerdict(facts);

          expect([0, 1, 2, 3]).toContain(result.exitCode);
          expect(typeof result.markdown).toBe('string');
          expect(result.markdown.length).toBeGreaterThan(0);
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 2: Verdict honesty — forbidden words', () => {
    it('partial or invalid coverage never contains "verified", "safe", "sound", "impossible", or "unreachable"', () => {
      fc.assert(
        fc.property(makeRandomSpecArb(), fc.constantFrom(...VERIFICATION_DEPTH_CHOICES), (spec, depth) => {
          const facts = makeBfsFactsFromSpec(spec, depth);
          const result = formatVerdict(facts);

          const coverage = facts.bfsPair ? getVerificationCoverage(facts.bfsPair.exported) : 'invalid';

          if (coverage === 'partial' || coverage === 'invalid') {
            const forbidden = ['verified', 'safe', 'sound', 'impossible', 'unreachable'];
            const lowerMarkdown = result.markdown.toLowerCase();
            for (const word of forbidden) {
              expect(lowerMarkdown).not.toContain(word);
            }
          }
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 3: Verdict sentence form', () => {
    it('verdict sentence matches allowed form for coverage/counterexample case', () => {
      fc.assert(
        fc.property(makeRandomSpecArb(), fc.constantFrom(...VERIFICATION_DEPTH_CHOICES), (spec, depth) => {
          const facts = makeBfsFactsFromSpec(spec, depth);
          const result = formatVerdict(facts);

          if (!facts.bfsPair) return true;

          const report = facts.bfsPair.exported;
          const coverage = getVerificationCoverage(report);
          const markdown = result.markdown.toLowerCase();

          if (coverage === 'complete' && report.isSound) {
            expect(markdown).toContain('no counterexample exists');
          } else if (coverage === 'complete' && report.deadlockTraces.length > 0 && report.invariantViolations.length === 0) {
            expect(markdown).toContain('deadlock exists');
          } else if (coverage === 'complete' && report.invariantViolations.length > 0 && report.deadlockTraces.length === 0) {
            expect(markdown).toContain('invariant violated');
          } else if (coverage === 'complete' && report.deadlockTraces.length > 0 && report.invariantViolations.length > 0) {
            expect(markdown).toContain('counterexamples exist');
          }

          return true;
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 4: Witness event sequence', () => {
    it('formatter markdown contains the first witness event sequence when present', () => {
      fc.assert(
        fc.property(makeRandomSpecArb(), fc.constantFrom(...VERIFICATION_DEPTH_CHOICES), (spec, depth) => {
          const facts = makeBfsFactsFromSpec(spec, depth);
          const result = formatVerdict(facts);

          if (!facts.bfsPair) return true;

          const report = facts.bfsPair.exported;
          
          // Get the first trace that would be shown in the markdown
          let firstTrace = report.deadlockTraces[0];
          if (!firstTrace) {
            firstTrace = report.invariantViolations[0];
          }
          
          if (firstTrace) {
            const events = firstTrace.frames
              .filter((f) => f.lastEvent !== null)
              .map((f) => f.lastEvent!);

            // Only verify witness appears if there are events in the trace
            if (events.length > 0) {
              const eventSequence = events.join(' → ');
              // The witness should appear in the markdown
              expect(result.markdown).toContain(eventSequence);
            }
          }

          return true;
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Unit tests: markdownEscape', () => {
    it('escapes all six special characters', () => {
      expect(markdownEscape('`')).toBe('\\`');
      expect(markdownEscape('*')).toBe('\\*');
      expect(markdownEscape('_')).toBe('\\_');
      expect(markdownEscape('[')).toBe('\\[');
      expect(markdownEscape(']')).toBe('\\]');
      expect(markdownEscape('\\')).toBe('\\\\');

      const mixed = '`test*_[name]\\path`';
      const escaped = markdownEscape(mixed);
      // Check that each special char is escaped with a backslash
      expect(escaped).toContain('\\`');
      expect(escaped).toContain('\\*');
      expect(escaped).toContain('\\_');
      expect(escaped).toContain('\\[');
      expect(escaped).toContain('\\]');
    });
  });

  describe('Unit tests: detectFormat', () => {
    it('detects played-run format', () => {
      const obj = { format: 'cryptcraft.played-run', version: 1, steps: [] };
      expect(detectFormat(obj)).toBe('played-run');
    });

    it('detects machine-json format', () => {
      const spec: StateMachineSpec = {
        id: 'test',
        name: 'Test',
        domain: 'workflow',
        description: '',
        initialNodeId: 'n0',
        initialVars: {},
        nodes: [{ id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 }],
        transitions: [],
        invariants: [],
      };
      expect(detectFormat(spec)).toBe('machine-json');
    });

    it('detects unknown format', () => {
      expect(detectFormat({ foo: 'bar' })).toBe('unknown');
      expect(detectFormat('string')).toBe('unknown');
      expect(detectFormat(null)).toBe('unknown');
    });
  });

  describe('Unit tests: Edited machine layout', () => {
    it('formats edited machine with preset match correctly', () => {
      const spec: StateMachineSpec = {
        id: 'idempotent-checkout',
        name: 'Idempotent Checkout',
        domain: 'workflow',
        description: 'Test',
        initialNodeId: 'n0',
        initialVars: { charges: 0 },
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
          { id: 'goal', label: 'Done', kind: 'goal' as const, x: 100, y: 0 },
        ],
        transitions: [
          {
            id: 't1',
            from: 'n0',
            to: 'goal',
            event: 'SUBMIT',
            guard: '',
            effects: 'charges = 1',
          },
        ],
        invariants: [
          {
            id: 'inv1',
            name: 'No double charge',
            description: 'charges <= 1',
            expr: 'charges <= 1',
          },
        ],
      };

      const exported = verifyMachine(spec);
      const shipped = verifyMachine(spec);

      const facts: VerdictFacts = {
        format: 'machine-json',
        bfsPair: {
          exported: { ...exported, maxDepth: 32 },
          shipped: { ...shipped, maxDepth: 32 },
          guardDiff: [],
          ruleDiff: [],
        },
        playedRun: null,
        rejectionReason: null,
        specId: spec.id,
        specName: spec.name,
        fileName: 'idempotent-checkout.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.markdown).toContain('**VERIFIED**');
      expect(result.markdown).toContain('Idempotent Checkout');
      expect(result.markdown).toContain('### This machine');
      expect(result.markdown).toContain('### Shipped scenario');
      expect(result.markdown).toContain('Same guards, effects and rules as the shipped scenario');
      expect(result.markdown).toContain('## Check it yourself');
      expect(result.markdown).toContain('node scripts/verdict.mjs idempotent-checkout.json --depth 32');
    });

    it('shows changed guards correctly', () => {
      const spec: StateMachineSpec = {
        id: 'test-spec',
        name: 'Test',
        domain: 'workflow',
        description: '',
        initialNodeId: 'n0',
        initialVars: { x: 0 },
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
          { id: 'goal', label: 'Goal', kind: 'goal' as const, x: 100, y: 0 },
        ],
        transitions: [
          {
            id: 't1',
            from: 'n0',
            to: 'goal',
            event: 'GO',
            guard: 'x < 10',
            effects: '',
          },
        ],
        invariants: [],
      };

      const exported = verifyMachine(spec);
      const shipped = verifyMachine(spec);

      const facts: VerdictFacts = {
        format: 'machine-json',
        bfsPair: {
          exported: { ...exported, maxDepth: 32 },
          shipped: { ...shipped, maxDepth: 32 },
          guardDiff: [
            {
              event: 'GO',
              original: { guard: 'x > 5' },
              edited: { guard: 'x < 10' },
            },
          ],
          ruleDiff: [],
        },
        playedRun: null,
        rejectionReason: null,
        specId: 'test-spec',
        specName: 'Test',
        fileName: 'test.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.markdown).toContain('Changed guards and effects');
      expect(result.markdown).toContain('- GO');
      expect(result.markdown).toContain('`x > 5` → `x < 10`');
    });

    it('shows changed rules and blocks comparison', () => {
      const spec: StateMachineSpec = {
        id: 'test-spec',
        name: 'Test',
        domain: 'workflow',
        description: '',
        initialNodeId: 'n0',
        initialVars: { charges: 0 },
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
        ],
        transitions: [],
        invariants: [
          {
            id: 'inv1',
            name: 'Charge limit',
            description: 'charges <= 1',
            expr: 'charges <= 1',
          },
        ],
      };

      const exported = verifyMachine(spec);
      const shipped = verifyMachine(spec);

      const facts: VerdictFacts = {
        format: 'machine-json',
        bfsPair: {
          exported: { ...exported, maxDepth: 32 },
          shipped: { ...shipped, maxDepth: 32 },
          guardDiff: [],
          ruleDiff: [
            {
              name: 'Charge limit',
              original: 'charges <= 1',
              edited: 'charges <= 2',
            },
          ],
        },
        playedRun: null,
        rejectionReason: null,
        specId: 'test-spec',
        specName: 'Test',
        fileName: 'test.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.markdown).toContain('The rule being checked was changed');
      expect(result.markdown).toContain('Changed rules');
      expect(result.markdown).toContain('Charge limit');
      expect(result.markdown).not.toContain('The edit removed the failure');
    });
  });

  describe('Unit tests: Played Run verdict', () => {
    it('formats escape proven verdict', () => {
      const spec: StateMachineSpec = {
        id: 'test-game',
        name: 'Test Game',
        domain: 'game',
        description: '',
        initialNodeId: 'n0',
        initialVars: {},
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
          { id: 'goal', label: 'Exit', kind: 'goal' as const, x: 100, y: 0 },
        ],
        transitions: [
          {
            id: 't1',
            from: 'n0',
            to: 'goal',
            event: 'ESCAPE',
            guard: '',
            effects: '',
          },
        ],
        invariants: [],
      };

      const report = verifyMachine(spec);

      const facts: VerdictFacts = {
        format: 'played-run',
        bfsPair: null,
        playedRun: {
          stepCount: 1,
          finalNodeLabel: 'Exit',
          finalNodeKind: 'goal',
          goalLabel: 'Exit',
          bfsReport: { ...report, maxDepth: 32 },
        },
        rejectionReason: null,
        specId: 'test-game',
        specName: 'Test Game',
        fileName: 'run.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.exitCode).toBe(0);
      expect(result.markdown).toContain('**ESCAPE PROVEN**');
      expect(result.markdown).toContain('A route to the exit was found');
    });

    it('formats softlock verdict', () => {
      const spec: StateMachineSpec = {
        id: 'test-game',
        name: 'Test Game',
        domain: 'game',
        description: '',
        initialNodeId: 'n0',
        initialVars: {},
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
          { id: 'goal', label: 'Exit', kind: 'goal' as const, x: 100, y: 0 },
        ],
        transitions: [],
        invariants: [],
      };

      const report = verifyMachine(spec);

      const facts: VerdictFacts = {
        format: 'played-run',
        bfsPair: null,
        playedRun: {
          stepCount: 0,
          finalNodeLabel: 'Start',
          finalNodeKind: 'normal',
          goalLabel: null,
          bfsReport: { ...report, maxDepth: 32 },
        },
        rejectionReason: null,
        specId: 'test-game',
        specName: 'Test Game',
        fileName: 'run.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.exitCode).toBe(1);
      expect(result.markdown).toContain('**SOFTLOCK**');
      expect(result.markdown).toContain('No route to any exit exists');
    });
  });

  describe('Unit tests: Check it yourself section', () => {
    it('present for exitCode 0–2, absent for exitCode 3', () => {
      const makeRejectFacts = (): VerdictFacts => ({
        format: 'machine-json',
        bfsPair: null,
        playedRun: null,
        rejectionReason: 'parse error',
        specId: null,
        specName: null,
        fileName: null,
      });

      const result = formatVerdict(makeRejectFacts());
      expect(result.exitCode).toBe(3);
      expect(result.markdown).not.toContain('## Check it yourself');
    });
  });

  describe('Unit tests: Initial-state violation', () => {
    it('shows initial state violation in its own section', () => {
      const spec: StateMachineSpec = {
        id: 'test',
        name: 'Test',
        domain: 'workflow',
        description: '',
        initialNodeId: 'n0',
        initialVars: { charges: 10 },
        nodes: [
          { id: 'n0', label: 'Start', kind: 'normal' as const, x: 0, y: 0 },
        ],
        transitions: [],
        invariants: [
          {
            id: 'inv1',
            name: 'Charge limit',
            description: '',
            expr: 'charges < 5',
          },
        ],
      };

      const exported = verifyMachine(spec);

      const facts: VerdictFacts = {
        format: 'machine-json',
        bfsPair: {
          exported: { ...exported, maxDepth: 32 },
          guardDiff: [],
          ruleDiff: [],
        },
        playedRun: null,
        rejectionReason: null,
        specId: 'test',
        specName: 'Test',
        fileName: 'test.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.exitCode).toBe(1);
      expect(result.markdown).toContain('### Initial state');
      expect(result.markdown).toContain('The starting state already breaks Charge limit');
    });
  });

  describe('Unit tests: exploredStates === 0 handling', () => {
    it('returns exitCode 3 for invalid rules', () => {
      const facts: VerdictFacts = {
        format: 'machine-json',
        bfsPair: {
          exported: {
            exploredStates: 0,
            exploredTransitions: 0,
            truncated: false,
            reachableNodeIds: [],
            unreachableNodeIds: [],
            deadlockTraces: [],
            invariantViolations: [],
            shortestGoalTrace: null,
            isSound: false,
            durationMs: 0,
            maxDepth: 32,
          },
          guardDiff: [],
          ruleDiff: [],
        },
        playedRun: null,
        rejectionReason: null,
        specId: 'test',
        specName: 'Test',
        fileName: 'test.json',
      };

      const result = formatVerdict(facts);
      
      expect(result.exitCode).toBe(3);
      expect(result.markdown).toContain('rules are invalid or could not be parsed');
    });
  });
});
