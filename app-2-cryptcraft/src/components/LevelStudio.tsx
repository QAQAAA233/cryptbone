import React, { useEffect, useState } from 'react';
import {
  getVerificationCoverage,
  validateEffects,
  validateExpr,
  type StateMachineSpec,
  type VerdictResult,
  type VerificationReport,
} from '@cryptbone/core';
import type { CryptLevel } from '../levels';

interface LevelStudioProps {
  spec: StateMachineSpec;
  level: CryptLevel;
  report: VerificationReport;
  /** Null while a rule is unfinished, because there is no run to report on. */
  verdict: VerdictResult | null;
  ruleResetNotice: boolean;
  practicePaused: boolean;
  onDownloadEvidence: () => void;
  onUpdateTransition: (id: string, patch: { guard?: string; effects?: string }) => void;
  onApplySoftlockFix: () => void;
  rulesHeadingRef: React.Ref<HTMLHeadingElement>;
  onReturnToActions: () => void;
}

export const LevelStudio: React.FC<LevelStudioProps> = ({
  spec,
  level,
  report,
  verdict,
  ruleResetNotice,
  practicePaused,
  onDownloadEvidence,
  onUpdateTransition,
  onApplySoftlockFix,
  rulesHeadingRef,
  onReturnToActions,
}) => {
  const coverage = getVerificationCoverage(report);
  const witness = report.shortestGoalTrace;
  const claim = witness ? (coverage === 'complete' ? 'MATHEMATICALLY WINNABLE' : 'ESCAPE PATH FOUND')
    : coverage === 'partial' ? 'SEARCH LIMIT REACHED'
    : coverage === 'invalid' ? 'VERIFICATION NOT RUN'
    : 'SOFTLOCK DETECTED';

  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => setCopyStatus(''), [verdict]);
  const copyVerdict = async () => {
    if (!verdict) return;
    try {
      await navigator.clipboard.writeText(verdict.markdown);
      setCopyStatus('Verdict copied. Paste it into a pull request or a chat.');
    } catch {
      setCopyStatus('This browser blocked the clipboard. Download the run and use scripts/verdict.mjs instead.');
    }
  };

  return (
    <aside className="cb-rail cb-rail--end">
      <div className={`cb-callout oracle-card ${witness ? 'cb-callout--ok' : coverage === 'complete' ? 'cb-callout--danger' : ''}`}>
        <div className="oracle-head">
          <span>LIVE SOFTLOCK ORACLE</span>
          <strong role="status">{claim}</strong>
        </div>
        {witness ? (
          <p className="oracle-copy">
            {coverage === 'complete' ? 'Proven shortest escape' : 'Replayable escape path found'} in{' '}
            <strong>{witness.frames.length}</strong> moves ({report.exploredStates} game states checked in {report.durationMs}ms).
            {coverage === 'partial' && ' Search is incomplete; shortest path and trap coverage are not proven.'}
            <br />
            <code>{witness.frames.map((f) => f.lastEvent).join(' -> ')}</code>
          </p>
        ) : coverage === 'partial' ? (
          <p className="oracle-copy">No exit was found within this search budget. A softlock is not proven; raise the search limit to keep checking.</p>
        ) : coverage === 'invalid' ? (
          <p className="oracle-copy">Check the guard or effect editor. No reachability claim was made.</p>
        ) : (
          <p className="oracle-copy">
            No reachable path leads to any Exit Goal across {report.exploredStates} states.
            {report.unreachableNodeIds.length > 0 && (
              <> Unreachable rooms: {report.unreachableNodeIds.join(', ')}.</>
            )}
          </p>
        )}

        {!witness && coverage === 'complete' && level.softlockShowcase && (
          <button className="cb-btn cb-btn--primary cb-btn--block btn-fix" onClick={onApplySoftlockFix}>
            {level.softlockShowcase.fixLabel}
          </button>
        )}
        <div className="evidence-actions">
          <button className="cb-btn" type="button" onClick={copyVerdict} disabled={!verdict} aria-describedby="run-evidence-help">
            Copy Verdict{' '}
            {verdict && verdict.exitCode !== 3 && (
              <span className={'cb-pill ' + ['cb-pill--ok', 'cb-pill--danger', 'cb-pill--warn'][verdict.exitCode]}>
                {['escape proven', 'softlock', 'not finished'][verdict.exitCode]}
              </span>
            )}
          </button>
          <button className="cb-btn cb-btn--ghost" type="button" onClick={onDownloadEvidence}
            disabled={!verdict} aria-describedby="run-evidence-help">
            Download Run
          </button>
        </div>
        <p className="studio-navigation-help" id="run-evidence-help" role="status">
          {copyStatus || (verdict
            ? 'The verdict is a short summary to share. The run file holds these rules and every move you played.'
            : 'Finish the rule you are editing first.')}
        </p>
      </div>

      {report.deadlockTraces.length > 0 && (
        <div className="cb-card">
          <div className="cb-label">Detected Trap Paths ({report.deadlockTraces.length})</div>
          {report.deadlockTraces.slice(0, 2).map((d, i) => (
            <div key={i} className="trap-item">
              {d.frames.length > 0
                ? d.frames.map((f) => f.lastEvent).join(' -> ')
                : 'Initial room trapped'}
            </div>
          ))}
        </div>
      )}

      <h3 id="level-rules" ref={rulesHeadingRef} tabIndex={-1} className="cb-label section-target">
        Level Door Guards &amp; Effects (Live Edit)
      </h3>
      <p className="studio-navigation-help" id="level-rules-help">
        Edits are local practice. Moves stay only if they replay with the same state. Press Esc to return to Door Actions.
      </p>
      {practicePaused && <p className="studio-navigation-help" role="status">
        Practice is paused while this rule is unfinished. Completing the edit checks your previous moves again.
      </p>}
      {ruleResetNotice && <p className="studio-navigation-help" role="status">
        Previous moves did not replay under the new rules. Practice restarted at the entrance; the built-in save is unchanged.
      </p>}
      <button className="cb-btn cb-btn--ghost section-jump" type="button" aria-controls="door-actions"
        onClick={onReturnToActions}>
        Back to Door Actions
      </button>
      <div className="studio-list" onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          onReturnToActions();
        }
      }}>
        {spec.transitions.map((tr) => {
          const gValid = validateExpr(tr.guard ?? '');
          const eValid = validateEffects(tr.effects ?? '');
          const prefix = 'studio-' + tr.id;
          const titleId = prefix + '-title';
          return (
            <div key={tr.id} className="cb-card">
              <div id={titleId} className="studio-tr-title">
                {tr.event} ({tr.from} -&gt; {tr.to})
              </div>
              <label htmlFor={prefix + '-guard'} id={prefix + '-guard-label'} className="cb-field-label">Guard</label>
              <input
                id={prefix + '-guard'}
                aria-labelledby={prefix + '-guard-label ' + titleId}
                aria-describedby="level-rules-help"
                aria-invalid={!gValid.ok}
                className={`cb-input ${gValid.ok ? '' : 'invalid'}`}
                value={tr.guard ?? ''}
                placeholder="empty = always open"
                onChange={(e) => onUpdateTransition(tr.id, { guard: e.target.value })}
              />
              <label htmlFor={prefix + '-effects'} id={prefix + '-effects-label'} className="cb-field-label">Effects</label>
              <input
                id={prefix + '-effects'}
                aria-labelledby={prefix + '-effects-label ' + titleId}
                aria-describedby="level-rules-help"
                aria-invalid={!eValid.ok}
                className={`cb-input ${eValid.ok ? '' : 'invalid'}`}
                value={tr.effects ?? ''}
                placeholder="e.g. boneKey = true"
                onChange={(e) => onUpdateTransition(tr.id, { effects: e.target.value })}
              />
            </div>
          );
        })}
      </div>
    </aside>
  );
};
