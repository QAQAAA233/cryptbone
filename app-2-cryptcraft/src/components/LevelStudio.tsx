import React from 'react';
import {
  validateEffects,
  validateExpr,
  type StateMachineSpec,
  type VerificationReport,
} from '@cryptbone/core';
import type { CryptLevel } from '../levels';

interface LevelStudioProps {
  spec: StateMachineSpec;
  level: CryptLevel;
  report: VerificationReport;
  onUpdateTransition: (id: string, patch: { guard?: string; effects?: string }) => void;
  onApplySoftlockFix: () => void;
}

export const LevelStudio: React.FC<LevelStudioProps> = ({
  spec,
  level,
  report,
  onUpdateTransition,
  onApplySoftlockFix,
}) => {
  const solvable = report.shortestGoalTrace !== null;

  return (
    <aside className="oracle-panel">
      <div className={`oracle-card ${solvable ? 'solvable' : 'softlocked'}`}>
        <div className="oracle-head">
          <span>LIVE SOFTLOCK ORACLE</span>
          <strong>{solvable ? 'MATHEMATICALLY WINNABLE' : 'SOFTLOCK DETECTED'}</strong>
        </div>
        {solvable && report.shortestGoalTrace ? (
          <p className="oracle-copy">
            Proven shortest escape in <strong>{report.shortestGoalTrace.frames.length}</strong>{' '}
            moves ({report.exploredStates} game states checked in {report.durationMs}ms):
            <br />
            <code>
              {report.shortestGoalTrace.frames.map((f) => f.lastEvent).join(' -> ')}
            </code>
          </p>
        ) : (
          <p className="oracle-copy">
            No reachable path leads to any Exit Goal across {report.exploredStates} states.
            {report.unreachableNodeIds.length > 0 && (
              <> Unreachable rooms: {report.unreachableNodeIds.join(', ')}.</>
            )}
          </p>
        )}

        {!solvable && level.softlockShowcase && (
          <button className="btn-fix" onClick={onApplySoftlockFix}>
            {level.softlockShowcase.fixLabel}
          </button>
        )}
      </div>

      {report.deadlockTraces.length > 0 && (
        <div className="trap-box">
          <div className="section-label">Detected Trap Paths ({report.deadlockTraces.length})</div>
          {report.deadlockTraces.slice(0, 2).map((d, i) => (
            <div key={i} className="trap-item">
              {d.frames.length > 0
                ? d.frames.map((f) => f.lastEvent).join(' -> ')
                : 'Initial room trapped'}
            </div>
          ))}
        </div>
      )}

      <div className="section-label">Level Door Guards &amp; Effects (Live Edit)</div>
      <div className="studio-list">
        {spec.transitions.map((tr) => {
          const gValid = validateExpr(tr.guard ?? '');
          const eValid = validateEffects(tr.effects ?? '');
          return (
            <div key={tr.id} className="studio-card">
              <div className="studio-tr-title">
                {tr.event} ({tr.from} -&gt; {tr.to})
              </div>
              <input
                className={`studio-input ${gValid.ok ? '' : 'invalid'}`}
                value={tr.guard ?? ''}
                placeholder="guard (empty = always open)"
                onChange={(e) => onUpdateTransition(tr.id, { guard: e.target.value })}
              />
              <input
                className={`studio-input ${eValid.ok ? '' : 'invalid'}`}
                value={tr.effects ?? ''}
                placeholder="effects (e.g. boneKey = true)"
                onChange={(e) => onUpdateTransition(tr.id, { effects: e.target.value })}
              />
            </div>
          );
        })}
      </div>
    </aside>
  );
};
