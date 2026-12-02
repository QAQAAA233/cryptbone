import { describe, expect, it } from 'vitest';
import { replayTrace, verifyMachine } from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from '../src/presets';
import { makeReplayPoint, replayModelTag, restoreReplayPoint } from '../src/replay_checkpoint';

const builtIns=WRAITHTRACE_PRESETS.map(p=>p.spec);
const base=builtIns.find(s=>s.id==='clean-tcp-handshake')!;
const trace=verifyMachine(base,{maxDepth:8}).shortestGoalTrace!;
const frozen=makeReplayPoint(base,base,8,trace,1)!;

describe('WraithTrace local replay checkpoint',()=>{
  it('restores exactly step 1 via the real shared engine, not the terminal step',()=>{
    const result=restoreReplayPoint(frozen,builtIns);
    const replay=replayTrace(base,trace.frames.map(f=>f.lastTransitionId!));
    expect(result).toMatchObject({depth:8,step:1,snapshot:replay.frames[0]});
    expect(result?.snapshot).not.toEqual(replay.frames[replay.frames.length-1]);
  });
  it('stores a position, not raw variables, model rules, or user edits',()=>{
    expect(Object.keys(JSON.parse(frozen)).sort()).toEqual(['depth','invariant','model','preset','status','step','transitions','version']);
    const alt=structuredClone(base);
    alt.transitions[0].guard='false';
    expect(makeReplayPoint(alt,base,8,trace,1)).toBeNull();
  });
  it('permits layout-only movement of the same built-in rules',()=>{
    const layout=structuredClone(base);
    layout.nodes[0].x=(layout.nodes[0].x??0)+31;
    expect(replayModelTag(layout)).toBe(replayModelTag(base));
    expect(restoreReplayPoint(frozen,[layout])?.step).toBe(1);
  });
  it('refuses a different model even if the preset identifier is unchanged',()=>{
    const drift=structuredClone(base);
    drift.initialVars={...drift.initialVars,extra_variable:1};
    expect(restoreReplayPoint(frozen,[drift])).toBeNull();
  });
  it('refuses unavailable trace, unsupported budget, and out-of-range step',()=>{
    for(const patch of [
      {transitions:['not-in-this-example']}, {depth:1}, {depth:0}, {step:99}, {step:-1},
      {status:'deadlock'}, {preset:'not-in-this-release'},
    ]) expect(restoreReplayPoint(JSON.stringify({...JSON.parse(frozen),...patch}),builtIns)).toBeNull();
  });
  it('refuses malformed, unexpectedly broad, or other-version data',()=>{
    for(const raw of [
      'not valid json',
      JSON.stringify({...JSON.parse(frozen),version:3}),
      JSON.stringify({...JSON.parse(frozen),rules:'not stored'}),
      ' '.repeat(8001),
    ]) expect(restoreReplayPoint(raw,builtIns)).toBeNull();
  });
  it('supports explicit initial and last step without converting between them',()=>{
    const a=makeReplayPoint(base,base,8,trace,0)!;
    const b=makeReplayPoint(base,base,8,trace,trace.frames.length)!;
    expect(restoreReplayPoint(a,builtIns)?.snapshot).toEqual(trace.initial);
    expect(restoreReplayPoint(b,builtIns)?.snapshot).toEqual(trace.frames.at(-1));
  });
});
