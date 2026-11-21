import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  applyEffects,
  deserializeSpec,
  evaluateBooleanExpr,
  replayTrace,
  serializeSpec,
  verifyMachine,
  type StateMachineSpec,
  type VarMap,
} from '../src/index';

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

const safeExprArb: fc.Arbitrary<string> = fc.letrec((tie) => ({
  atom: fc.oneof(
    varNameArb,
    intArb.map(String),
    fc.boolean().map(String)
  ),
  cmp: fc.tuple(varNameArb, fc.constantFrom('==', '!=', '<', '<=', '>', '>='), intArb).map(
    ([v, op, n]) => `${v} ${op} ${n}`
  ),
  expr: fc.oneof(
    { depthSize: 'small' },
    tie('cmp') as fc.Arbitrary<string>,
    fc.tuple(tie('cmp') as fc.Arbitrary<string>, fc.constantFrom('&&', '||'), tie('cmp') as fc.Arbitrary<string>).map(
      ([l, op, r]) => `(${l}) ${op} (${r})`
    ),
    (tie('cmp') as fc.Arbitrary<string>).map((c) => `!(${c})`)
  ),
})).expr;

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

describe('@cryptbone/core Property-Based Tests', () => {
  it('evaluateBooleanExpr is pure, deterministic, and never mutates vars', () => {
    fc.assert(
      fc.property(safeExprArb, envArb, (expr, vars) => {
        const snapshot = structuredClone(vars);
        const r1 = evaluateBooleanExpr(expr, vars);
        const r2 = evaluateBooleanExpr(expr, vars);
        expect(r1).toBe(r2);
        expect(typeof r1).toBe('boolean');
        expect(vars).toEqual(snapshot);
      }),
      { numRuns: 150 }
    );
  });

  it('applyEffects never mutates the input VarMap', () => {
    fc.assert(
      fc.property(envArb, fc.integer({ min: 1, max: 5 }), (vars, inc) => {
        const before = structuredClone(vars);
        const next = applyEffects(`a += ${inc}; retries += 1; hasKey = true`, vars);
        expect(vars).toEqual(before);
        expect(next.a).toBe(Number(before.a) + inc);
        expect(next.hasKey).toBe(true);
      }),
      { numRuns: 100 }
    );
  });

  it('every counterexample found by verifyMachine reproduces identically in replayTrace', () => {
    fc.assert(
      fc.property(makeRandomSpecArb(), (spec) => {
        const report = verifyMachine(spec, { maxStates: 600, maxDepth: 12 });

        for (const violation of report.invariantViolations) {
          const tids = violation.frames.map((f) => f.lastTransitionId!).filter(Boolean);
          const replayed = replayTrace(spec, tids);
          expect(replayed.status).toBe('invariant_violated');
          expect(replayed.violatedInvariantId).toBe(violation.violatedInvariantId);
          expect(replayed.frames).toEqual(violation.frames);
        }

        for (const deadlock of report.deadlockTraces) {
          const tids = deadlock.frames.map((f) => f.lastTransitionId!).filter(Boolean);
          const replayed = replayTrace(spec, tids);
          expect(replayed.status).toBe('deadlock');
          expect(replayed.frames).toEqual(deadlock.frames);
        }

        if (report.shortestGoalTrace) {
          const tids = report.shortestGoalTrace.frames
            .map((f) => f.lastTransitionId!)
            .filter(Boolean);
          const replayed = replayTrace(spec, tids);
          expect(replayed.status).toBe('goal_reached');
        }
      }),
      { numRuns: 80 }
    );
  });

  it('serialization round-trip preserves exact verification report verdicts', () => {
    fc.assert(
      fc.property(makeRandomSpecArb(), (spec) => {
        const roundTripped = deserializeSpec(serializeSpec(spec));
        const r1 = verifyMachine(spec, { maxStates: 400, maxDepth: 10 });
        const r2 = verifyMachine(roundTripped, { maxStates: 400, maxDepth: 10 });

        expect(r2.isSound).toBe(r1.isSound);
        expect(r2.exploredStates).toBe(r1.exploredStates);
        expect(r2.deadlockTraces.length).toBe(r1.deadlockTraces.length);
        expect(r2.invariantViolations.length).toBe(r1.invariantViolations.length);
        expect(r2.shortestGoalTrace?.frames.length ?? null).toBe(
          r1.shortestGoalTrace?.frames.length ?? null
        );
      }),
      { numRuns: 50 }
    );
  });

  it('BFS shortestGoalTrace is optimal: no valid goal trace is shorter', () => {
    fc.assert(
      fc.property(
        makeRandomSpecArb(),
        fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 8 }),
        (spec, walk) => {
          const report = verifyMachine(spec, { maxStates: 1000, maxDepth: 10 });
          if (!report.shortestGoalTrace || report.truncated) return;

          const validTids: string[] = [];
          let currNode = spec.initialNodeId;
          let vars = { ...spec.initialVars };
          for (const choice of walk) {
            const node = spec.nodes.find((n) => n.id === currNode);
            if (node?.kind === 'goal' || node?.kind === 'hazard') break;
            const enabled = spec.transitions.filter(
              (t) => t.from === currNode && evaluateBooleanExpr(t.guard, vars)
            );
            if (enabled.length === 0) break;
            const chosen = enabled[choice % enabled.length];
            validTids.push(chosen.id);
            vars = applyEffects(chosen.effects, vars);
            currNode = chosen.to;
            const replayed = replayTrace(spec, validTids);
            if (replayed.status === 'invariant_violated') break;
            if (replayed.status === 'goal_reached') {
              expect(replayed.frames.length).toBeGreaterThanOrEqual(
                report.shortestGoalTrace.frames.length
              );
              break;
            }
          }
        }
      ),
      { numRuns: 80 }
    );
  });
});
