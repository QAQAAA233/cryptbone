import { describe, expect, it } from 'vitest';
import { createInitialSnapshot, replayTrace, stepMachine, verifyMachine } from '@cryptbone/core';
import { CRYPT_LEVELS } from '../src/levels';

// Level V is the fifth entry (index 4).
const nave = CRYPT_LEVELS[4];
const { spec } = nave;

// The proven shortest route: 6 moves.
// DESCEND_CRYPT → DROP_TO_UNDERCROFT → CRAWL_EAST → BACK_TO_VESTRY → WALK_TO_CHANCEL → OPEN_SANCTUARY
const PROVEN_ROUTE = [
  't_narthex_crypt',
  't_crypt_undercroft',
  't_undercroft_chancel',
  't_chancel_vestry',
  't_vestry_chancel',
  't_chancel_sanctuary',
];

describe('V. The Guttering Nave — structure', () => {
  it('is the fifth level in CRYPT_LEVELS', () => {
    expect(spec.id).toBe('level-5-nave');
    expect(nave.parMoves).toBe(6);
  });

  it('complete BFS at depth 32 finds no counterexample outside the intended traps', () => {
    const report = verifyMachine(spec);
    expect(report.truncated).toBe(false);
    // All nodes reachable.
    expect(report.unreachableNodeIds).toHaveLength(0);
    expect(report.reachableNodeIds).toContain('sanctuary');
    // No invariant violations: the candle-out trap is a deadlock, not an invariant breach.
    expect(report.invariantViolations).toHaveLength(0);
  });

  it('every intended trap is a deadlock, not an invariant violation', () => {
    const report = verifyMachine(spec);
    expect(report.deadlockTraces.length).toBeGreaterThan(0);
    expect(report.invariantViolations).toHaveLength(0);
  });
});

describe('V. The Guttering Nave — proven route', () => {
  it('replays the 6-move route and reaches the goal', () => {
    const trace = replayTrace(spec, PROVEN_ROUTE);
    expect(trace.status).toBe('goal_reached');
    expect(trace.frames).toHaveLength(6);
    const last = trace.frames.at(-1)!;
    expect(last.nodeId).toBe('sanctuary');
    expect(last.vars.compass).toBe(true);
    expect(last.vars.seal).toBe(true);
    expect(last.vars.candle).toBeGreaterThan(0);
  });

  it('BFS shortest path matches parMoves of 6', () => {
    const report = verifyMachine(spec);
    expect(report.shortestGoalTrace).not.toBeNull();
    expect(report.shortestGoalTrace!.frames).toHaveLength(nave.parMoves);
  });

  it('no route shorter than 6 moves reaches the goal', () => {
    // Exhaust all paths up to 5 moves; none should reach sanctuary.
    function dfs(nodeId: string, vars: Record<string, unknown>, depth: number): boolean {
      if (depth === 0) return false;
      const snap = { nodeId, vars, step: 0, lastTransitionId: null, lastEvent: null };
      for (const t of spec.transitions.filter((tr) => tr.from === nodeId)) {
        let next: ReturnType<typeof stepMachine>['next'];
        try {
          ({ next } = stepMachine(spec, snap, t.id));
        } catch {
          continue; // guard failed
        }
        if (next.nodeId === 'sanctuary') return true;
        if (dfs(next.nodeId, next.vars as Record<string, unknown>, depth - 1)) return true;
      }
      return false;
    }
    expect(
      dfs('narthex', spec.initialVars as Record<string, unknown>, 5)
    ).toBe(false);
  });
});

describe('V. The Guttering Nave — trap 1: Bell Tower', () => {
  // Spending candle on the Narthex↔Transept loop then ascending the Bell Tower
  // leaves the player stranded (candle=1, FLEE_TOWER requires candle>=2).
  it('fleeing Bell Tower with candle=1 breaks inv-candle (candle goes 1 → 0)', () => {
    // Route: N→T(6)→N(5)→T(4)→N(3)→T(2)→Tower(1)→Transept(0) — FLEE_TOWER has no guard.
    const trap = [
      't_narthex_transept',
      't_transept_narthex',
      't_narthex_transept',
      't_transept_narthex',
      't_narthex_transept',
      't_transept_tower',
      't_tower_transept',
    ];
    const trace = replayTrace(spec, trap);
    expect(trace.status).toBe('invariant_violated');
    expect(trace.violatedInvariantId).toBe('inv-candle');
    const last = trace.frames.at(-1)!;
    expect(last.nodeId).toBe('transept');
    expect(last.vars.candle).toBe(0);
  });

  it('Bell Tower is escapable with enough candle — flame survives', () => {
    // Narthex→Transept→BellTower→Transept  (candle: 7→6→5→4)
    const safe = [
      't_narthex_transept',
      't_transept_tower',
      't_tower_transept',
    ];
    const trace = replayTrace(spec, safe);
    expect(trace.status).toBe('ok');
    expect(trace.frames.at(-1)!.nodeId).toBe('transept');
    expect(trace.frames.at(-1)!.vars.candle).toBe(4);
  });
});

describe('V. The Guttering Nave — trap 2: Undercroft with candle = 1', () => {
  // Wandering the Narthex↔Transept loop burns candle. Dropping into the
  // Undercroft with only 1 candle left leaves the player unable to crawl east
  // (guard requires candle >= 2).
  it('arriving at Undercroft with candle=1 is a deadlock', () => {
    // N→T(6)→N(5)→T(4)→N(3)→CryptPassage(2)→Undercroft(1)
    const trap = [
      't_narthex_transept',
      't_transept_narthex',
      't_narthex_transept',
      't_transept_narthex',
      't_narthex_crypt',
      't_crypt_undercroft',
    ];
    const trace = replayTrace(spec, trap);
    expect(trace.status).toBe('deadlock');
    const last = trace.frames.at(-1)!;
    expect(last.nodeId).toBe('undercroft');
    expect(last.vars.candle).toBe(1);
    expect(last.vars.compass).toBe(true);
  });
});

describe('V. The Guttering Nave — wrong order: Seal before Compass', () => {
  // The obvious route collects the Seal first (Narthex→Transept→Vestry→Chancel)
  // then finds the Compass inaccessible: Chancel has no path back to the Undercroft.
  it('collecting Seal first leaves the player deadlocked in Chancel without Compass', () => {
    // N→Transept(6)→Vestry(5,seal)→Chancel(4,seal,no-compass)
    // At Chancel: OPEN_SANCTUARY guard requires compass — fails.
    // BACK_TO_VESTRY goes back to Vestry but no route exists to Undercroft from there.
    // Keep going back and forth until candle expires.
    const wrongOrder = [
      't_narthex_transept',
      't_transept_vestry',   // picks up seal
      't_vestry_chancel',    // at Chancel: compass=false, cannot open sanctuary
    ];
    const trace = replayTrace(spec, wrongOrder);
    expect(trace.status).toBe('ok');
    const snap = trace.frames.at(-1)!;
    expect(snap.nodeId).toBe('chancel');
    expect(snap.vars.seal).toBe(true);
    expect(snap.vars.compass).toBe(false);

    // Confirm OPEN_SANCTUARY is not available here.
    const availableEvents = spec.transitions
      .filter(
        (t) =>
          t.from === 'chancel' &&
          (() => {
            try {
              stepMachine(spec, snap, t.id);
              return true;
            } catch {
              return false;
            }
          })()
      )
      .map((t) => t.event);
    expect(availableEvents).not.toContain('OPEN_SANCTUARY');
  });

  it('no path from Chancel reaches Undercroft (Compass is permanently cut off after the wrong turn)', () => {
    // BFS from the wrong-order arrival state: chancel, seal=true, compass=false, candle=4.
    // Reachable nodes from that state should never include undercroft.
    function bfsFrom(
      startNodeId: string,
      startVars: Record<string, unknown>,
      budget: number
    ): Set<string> {
      const visited = new Set<string>();
      type Frame = { nodeId: string; vars: Record<string, unknown>; depth: number };
      const queue: Frame[] = [{ nodeId: startNodeId, vars: startVars, depth: 0 }];
      while (queue.length > 0) {
        const { nodeId, vars, depth } = queue.shift()!;
        visited.add(nodeId);
        if (depth >= budget) continue;
        const snap = { nodeId, vars, step: 0, lastTransitionId: null, lastEvent: null };
        for (const t of spec.transitions.filter((tr) => tr.from === nodeId)) {
          try {
            const { next } = stepMachine(spec, snap, t.id);
            const key = `${next.nodeId}:${JSON.stringify(next.vars)}`;
            if (!visited.has(key)) {
              visited.add(key);
              queue.push({ nodeId: next.nodeId, vars: next.vars as Record<string, unknown>, depth: depth + 1 });
            }
          } catch {
            // guard failed — skip
          }
        }
      }
      return visited;
    }

    const reachable = bfsFrom('chancel', { candle: 4, compass: false, seal: true }, 10);
    // undercroft is not reachable from this state — no route back through Crypt Passage.
    const reachableNodes = new Set(
      [...reachable].map((k) => k.split(':')[0])
    );
    expect(reachableNodes.has('undercroft')).toBe(false);
    expect(reachableNodes.has('crypt_passage')).toBe(false);
  });
});
