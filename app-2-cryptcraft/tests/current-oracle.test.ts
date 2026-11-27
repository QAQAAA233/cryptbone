import { createInitialSnapshot, stepMachine, verifyMachine } from '@cryptbone/core';
import { describe, expect, it } from 'vitest';
import { getCurrentOracleHint } from '../src/current-oracle';
import { CRYPT_LEVELS } from '../src/levels';

describe('CryptCraft Oracle from the actual player state', () => {
  const spec = CRYPT_LEVELS[1].spec;
  const start = createInitialSnapshot(spec);
  const gears = stepMachine(spec, start, 'c2_gears').next;
  const earlyHall = stepMachine(spec, gears, 'c2_pull_iron').next;

  it('preserves the studio report while routing via currently open recovery doors', () => {
    expect(verifyMachine(spec).shortestGoalTrace?.frames[0].lastTransitionId).toBe('c2_alcove');
    expect(getCurrentOracleHint(spec, gears, 32)).toEqual({ status: 'found', transitionId: 'c2_gears_west', remainingMoves: 6 });
    expect(getCurrentOracleHint(spec, earlyHall, 32)).toEqual({ status: 'found', transitionId: 'c2_retry_gears', remainingMoves: 7 });
    expect(getCurrentOracleHint(spec, start, 32)).toEqual({ status: 'found', transitionId: 'c2_alcove', remainingMoves: 5 });
    expect(start.vars).toEqual({ sigil: false, ironLever: false, bridgeOpen: false, hp: 3 });
    expect(spec.initialNodeId).toBe('landing');
  });

  it('uses inventory as well as room identity', () => {
    const hasSigil = {
      ...gears, vars: { ...gears.vars, sigil: true },
    };
    expect(getCurrentOracleHint(spec, hasSigil, 32)).toEqual({ status: 'found', transitionId: 'c2_pull_iron', remainingMoves: 2 });
    expect(getCurrentOracleHint(spec, gears, 32)).toMatchObject({ transitionId: 'c2_gears_west' });
  });

  it('separates shallow search from proven no route and completed exit', () => {
    expect(getCurrentOracleHint(spec, earlyHall, 0)).toEqual({ status: 'limit' });
    const gargoyle = CRYPT_LEVELS[2].spec;
    const cornered = stepMachine(gargoyle, createInitialSnapshot(gargoyle), 'c3_shortcut').next;
    expect(getCurrentOracleHint(gargoyle, cornered, 32)).toEqual({ status: 'blocked' });
    expect(getCurrentOracleHint(spec, { ...start, nodeId:'sanctum' }, 0)).toEqual({ status: 'goal' });
  });

  it('does not advise a move after fatal or invalid states', () => {
    expect(getCurrentOracleHint(spec, { ...start, nodeId:'missing' }, 32)).toEqual({ status: 'invalid' });
    expect(getCurrentOracleHint(spec, { ...start, vars: { ...start.vars, hp:0 } }, 32)).toEqual({ status: 'blocked' });
  });
});
