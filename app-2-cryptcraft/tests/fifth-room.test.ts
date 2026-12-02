import { describe, expect, it } from 'vitest';
import { replayTrace, verifyMachine } from '@cryptbone/core';
import { CRYPT_LEVELS } from '../src/levels';

const { spec, parMoves } = CRYPT_LEVELS[4];
const play = (...events: string[]) => {
  let room = spec.initialNodeId;
  return replayTrace(spec, events.map((event) => {
    const door = spec.transitions.find((t) => t.from === room && t.event === event)!;
    room = door.to;
    return door.id;
  }));
};
const WASTE = ['CLIMB_NORTH', 'RETURN_NARTHEX', 'CLIMB_NORTH', 'RETURN_NARTHEX'];

describe('V. The Guttering Nave', () => {
  it('can be escaped in six moves and no fewer, and every room can be entered', () => {
    const report = verifyMachine(spec);
    expect(report).toMatchObject({ truncated: false, unreachableNodeIds: [] });
    expect(report.shortestGoalTrace!.frames.map((f) => f.lastEvent)).toEqual([
      'DESCEND_CRYPT', 'DROP_TO_UNDERCROFT', 'CRAWL_EAST', 'BACK_TO_VESTRY', 'WALK_TO_CHANCEL', 'OPEN_SANCTUARY',
    ]);
    expect(report.shortestGoalTrace!.frames).toHaveLength(parMoves);
  });

  it('lets the flame die on the tower stairs after too much wandering', () => {
    const trace = play(...WASTE, 'CLIMB_NORTH', 'ASCEND_TOWER', 'FLEE_TOWER');
    expect(trace).toMatchObject({ status: 'invariant_violated', violatedInvariantId: 'inv-candle' });
    expect(trace.frames.at(-2)!.vars.candle).toBe(1);
    expect(trace.frames.at(-1)!.vars.candle).toBe(0);
    expect(play('CLIMB_NORTH', 'ASCEND_TOWER', 'FLEE_TOWER').status).toBe('ok');
  });

  it('strands a player who drops into the Undercroft with the last of the candle', () => {
    const trace = play(...WASTE, 'DESCEND_CRYPT', 'DROP_TO_UNDERCROFT');
    expect(trace.status).toBe('deadlock');
    expect(trace.frames.at(-1)).toMatchObject({ nodeId: 'undercroft', vars: { candle: 1, compass: true } });
  });

  it('has no way out once the Seal is taken before the Compass', () => {
    const { nodeId, vars } = play('CLIMB_NORTH', 'ENTER_VESTRY', 'WALK_TO_CHANCEL').frames.at(-1)!;
    expect(vars).toMatchObject({ seal: true, compass: false });
    const after = verifyMachine({ ...spec, initialNodeId: nodeId, initialVars: vars });
    expect(after).toMatchObject({ truncated: false, shortestGoalTrace: null });
  });

  it('keeps its rooms far enough apart for their labels', () => {
    for (const a of spec.nodes) {
      for (const b of spec.nodes) {
        if (a.id < b.id) expect(Math.abs(a.x - b.x) >= 140 || Math.abs(a.y - b.y) >= 100, `${a.id} and ${b.id}`).toBe(true);
      }
    }
  });
});
