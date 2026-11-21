import React, { useState } from 'react';
import {
  validateEffects,
  validateExpr,
  type CausalTrace,
  type StateMachineSpec,
  type VerificationReport,
} from '@cryptbone/core';
import type { HauntedPreset } from '../presets';

interface InspectorPanelProps {
  spec: StateMachineSpec;
  preset: HauntedPreset | null;
  report: VerificationReport;
  activeTrace: CausalTrace | null;
  activeStep: number;
  onSelectTrace: (trace: CausalTrace | null) => void;
  onApplySuggestedFix: () => void;
  onUpdateTransition: (id: string, patch: { guard?: string; effects?: string }) => void;
  onUpdateInvariant: (id: string, expr: string) => void;
  onOpenExport: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  spec,
  preset,
  report,
  activeTrace,
  activeStep,
  onSelectTrace,
  onApplySuggestedFix,
  onUpdateTransition,
  onUpdateInvariant,
  onOpenExport,
}) => {
  const [tab, setTab] = useState<'poltergeists' | 'rules'>('poltergeists');

  const frames = activeTrace ? [activeTrace.initial, ...activeTrace.frames] : [];
  const currentFrame = frames[Math.min(activeStep, Math.max(0, frames.length - 1))];
  const prevFrame = activeStep > 0 ? frames[activeStep - 1] : null;

  return (
    <aside className="inspector-panel">
      <div className="panel-tabs">
        <button
          className={`tab-btn ${tab === 'poltergeists' ? 'active' : ''}`}
          onClick={() => setTab('poltergeists')}
        >
          Poltergeists ({report.invariantViolations.length + report.deadlockTraces.length})
        </button>
        <button
          className={`tab-btn ${tab === 'rules' ? 'active' : ''}`}
          onClick={() => setTab('rules')}
        >
          Guards &amp; Invariants
        </button>
      </div>

      {tab === 'poltergeists' ? (
        <div className="panel-body">
          {!report.isSound && preset?.suggestedFix && (
            <div className="fix-banner">
              <div className="fix-title">Exorcism Patch Available</div>
              <p className="fix-desc">{preset.suggestedFix.description}</p>
              <button className="btn-primary" onClick={onApplySuggestedFix}>
                Apply Fix: {preset.suggestedFix.label}
              </button>
            </div>
          )}

          {report.isSound && (
            <div className="purified-banner">
              <strong>Purified Model</strong>
              <p>
                BFS verified {report.exploredStates} reachable states and{' '}
                {report.exploredTransitions} transitions in {report.durationMs}ms with zero
                invariant violations or deadlocks.
              </p>
            </div>
          )}

          {report.invariantViolations.map((trace, i) => (
            <div
              key={`viol-${i}`}
              className={`trace-card hazard ${activeTrace === trace ? 'selected' : ''}`}
              onClick={() => onSelectTrace(trace)}
            >
              <div className="trace-header">
                <span className="pill-crimson">Invariant Violated</span>
                <span>{trace.frames.length} steps</span>
              </div>
              <div className="trace-name">{trace.violatedInvariantName}</div>
              <div className="trace-path">
                {trace.frames.map((f) => f.lastEvent).join(' -> ')}
              </div>
            </div>
          ))}

          {report.deadlockTraces.map((trace, i) => (
            <div
              key={`dead-${i}`}
              className={`trace-card hazard ${activeTrace === trace ? 'selected' : ''}`}
              onClick={() => onSelectTrace(trace)}
            >
              <div className="trace-header">
                <span className="pill-amber">Deadlock / Trap</span>
                <span>{trace.frames.length} steps</span>
              </div>
              <div className="trace-name">
                Stuck at{' '}
                {trace.frames.length > 0
                  ? trace.frames[trace.frames.length - 1].nodeId
                  : trace.initial.nodeId}
              </div>
              <div className="trace-path">
                {trace.frames.length > 0
                  ? trace.frames.map((f) => f.lastEvent).join(' -> ')
                  : '(Initial state has no outgoing transitions)'}
              </div>
            </div>
          ))}

          {report.shortestGoalTrace && (
            <div
              className={`trace-card ok ${
                activeTrace === report.shortestGoalTrace ? 'selected' : ''
              }`}
              onClick={() => onSelectTrace(report.shortestGoalTrace)}
            >
              <div className="trace-header">
                <span className="pill-cyan">Shortest Goal Path</span>
                <span>{report.shortestGoalTrace.frames.length} steps</span>
              </div>
              <div className="trace-path">
                {report.shortestGoalTrace.frames.map((f) => f.lastEvent).join(' -> ')}
              </div>
            </div>
          )}

          {currentFrame && (
            <div className="var-diff-box">
              <div className="section-label">
                Snapshot Vars (Step {currentFrame.step}: {currentFrame.nodeId})
              </div>
              <div className="var-list">
                {Object.entries(currentFrame.vars).map(([k, val]) => {
                  const changed = prevFrame && prevFrame.vars[k] !== val;
                  return (
                    <div key={k} className={`var-row ${changed ? 'changed' : ''}`}>
                      <span className="var-key">{k}</span>
                      <span className="var-val">
                        {changed ? `${String(prevFrame.vars[k])} -> ` : ''}
                        {JSON.stringify(val)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <button className="btn-secondary full-width" onClick={onOpenExport}>
            Export PBT Suite &amp; Kiro Spec
          </button>
        </div>
      ) : (
        <div className="panel-body">
          <div className="section-label">Safety Invariants</div>
          {spec.invariants.map((inv) => {
            const valid = validateExpr(inv.expr);
            return (
              <div key={inv.id} className="rule-editor-card">
                <div className="rule-title">{inv.name}</div>
                <input
                  className={`code-input ${valid.ok ? '' : 'invalid'}`}
                  value={inv.expr}
                  onChange={(e) => onUpdateInvariant(inv.id, e.target.value)}
                />
                {!valid.ok && <div className="input-err">{valid.error}</div>}
              </div>
            );
          })}

          <div className="section-label">Transitions (Live Guard &amp; Effect Editor)</div>
          {spec.transitions.map((tr) => {
            const gCheck = validateExpr(tr.guard ?? '');
            const eCheck = validateEffects(tr.effects ?? '');
            return (
              <div key={tr.id} className="rule-editor-card">
                <div className="rule-title">
                  {tr.event}{' '}
                  <span className="muted">
                    ({tr.from} -&gt; {tr.to})
                  </span>
                </div>
                <label className="field-label">Guard</label>
                <input
                  className={`code-input ${gCheck.ok ? '' : 'invalid'}`}
                  placeholder="true (always enabled)"
                  value={tr.guard ?? ''}
                  onChange={(e) => onUpdateTransition(tr.id, { guard: e.target.value })}
                />
                {!gCheck.ok && <div className="input-err">{gCheck.error}</div>}
                <label className="field-label">Effects</label>
                <input
                  className={`code-input ${eCheck.ok ? '' : 'invalid'}`}
                  placeholder="e.g. charges += 1"
                  value={tr.effects ?? ''}
                  onChange={(e) => onUpdateTransition(tr.id, { effects: e.target.value })}
                />
                {!eCheck.ok && <div className="input-err">{eCheck.error}</div>}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
};
