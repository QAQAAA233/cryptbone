import React, { useEffect, useMemo, useState } from 'react';
import {
  createInitialSnapshot,
  getAvailableTransitions,
  stepMachine,
  verifyMachine,
  type CausalTrace,
  type StateMachineSpec,
} from '@cryptbone/core';
import { SPECTERFLOW_PRESETS } from './presets';
import { GraphCanvas } from './components/GraphCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { ExportModal } from './components/ExportModal';

export function App() {
  const [presetIdx, setPresetIdx] = useState(0);
  const [spec, setSpec] = useState<StateMachineSpec>(() =>
    structuredClone(SPECTERFLOW_PRESETS[0].spec)
  );
  const [selectedTrace, setSelectedTrace] = useState<CausalTrace | null>(null);
  const [traceStep, setTraceStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [manualSnap, setManualSnap] = useState(() =>
    createInitialSnapshot(SPECTERFLOW_PRESETS[0].spec)
  );
  const [showExport, setShowExport] = useState(false);

  const activePreset = SPECTERFLOW_PRESETS[presetIdx] ?? null;

  const report = useMemo(() => {
    try {
      return verifyMachine(spec);
    } catch {
      return {
        exploredStates: 0,
        exploredTransitions: 0,
        truncated: false,
        reachableNodeIds: [],
        unreachableNodeIds: spec.nodes.map((n) => n.id),
        deadlockTraces: [],
        invariantViolations: [],
        shortestGoalTrace: null,
        isSound: false,
        durationMs: 0,
      };
    }
  }, [spec]);

  const effectiveTrace =
    selectedTrace ??
    report.invariantViolations[0] ??
    report.deadlockTraces[0] ??
    report.shortestGoalTrace ??
    null;

  useEffect(() => {
    if (!effectiveTrace) {
      setTraceStep(0);
      return;
    }
    setTraceStep(effectiveTrace.frames.length);
    setPlaying(false);
  }, [effectiveTrace]);

  useEffect(() => {
    if (!playing || !effectiveTrace) return;
    if (traceStep >= effectiveTrace.frames.length) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setTraceStep((s) => s + 1), 650);
    return () => clearTimeout(timer);
  }, [playing, traceStep, effectiveTrace]);

  const handleSelectPreset = (idx: number) => {
    const nextSpec = structuredClone(SPECTERFLOW_PRESETS[idx].spec);
    setPresetIdx(idx);
    setSpec(nextSpec);
    setSelectedTrace(null);
    setManualSnap(createInitialSnapshot(nextSpec));
  };

  const handleApplySuggestedFix = () => {
    const fix = activePreset?.suggestedFix;
    if (!fix) return;
    setSpec((prev) => ({
      ...prev,
      transitions: prev.transitions.map((t) =>
        t.id === fix.transitionId
          ? {
              ...t,
              guard: fix.newGuard,
              effects: fix.newEffects !== undefined ? fix.newEffects : t.effects,
            }
          : t
      ),
    }));
    setSelectedTrace(null);
  };

  const handleMoveNode = (nodeId: string, x: number, y: number) => {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, x, y } : n)),
    }));
  };

  const handleUpdateTransition = (id: string, patch: { guard?: string; effects?: string }) => {
    setSpec((prev) => ({
      ...prev,
      transitions: prev.transitions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
    setSelectedTrace(null);
  };

  const handleUpdateInvariant = (id: string, expr: string) => {
    setSpec((prev) => ({
      ...prev,
      invariants: prev.invariants.map((inv) => (inv.id === id ? { ...inv, expr } : inv)),
    }));
    setSelectedTrace(null);
  };

  const frames = effectiveTrace ? [effectiveTrace.initial, ...effectiveTrace.frames] : [];
  const currentTraceSnap =
    frames.length > 0
      ? frames[Math.min(traceStep, frames.length - 1)]
      : manualSnap;

  const manualAvailable = useMemo(
    () => getAvailableTransitions(spec, manualSnap),
    [spec, manualSnap]
  );

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <span className="brand-skull">CryptBone // App 1</span>
          <h1>SpecterFlow</h1>
          <span className="tagline">Protocol &amp; Workflow Poltergeist Exorcist</span>
        </div>
        <div className="telemetry-strip">
          <div className={`status-badge ${report.isSound ? 'sound' : 'haunted'}`}>
            {report.isSound
              ? 'PURIFIED — 0 Poltergeists'
              : `HAUNTED — ${report.invariantViolations.length + report.deadlockTraces.length} Issue(s)`}
          </div>
          <div className="metric-chip">
            <span>States</span>
            <strong>{report.exploredStates}</strong>
          </div>
          <div className="metric-chip">
            <span>Reachable</span>
            <strong>
              {report.reachableNodeIds.length}/{spec.nodes.length}
            </strong>
          </div>
          <div className="metric-chip">
            <span>Verify</span>
            <strong>{report.durationMs}ms</strong>
          </div>
          <button className="btn-ghost" onClick={() => handleSelectPreset(presetIdx)}>
            Reset Preset
          </button>
        </div>
      </header>

      <div className="workspace-grid">
        <aside className="preset-sidebar">
          <div className="section-label">Haunted Scenarios</div>
          <div className="preset-list">
            {SPECTERFLOW_PRESETS.map((item, idx) => (
              <button
                key={item.spec.id}
                className={`preset-btn ${idx === presetIdx ? 'active' : ''}`}
                onClick={() => handleSelectPreset(idx)}
              >
                <div className="preset-name">{item.spec.name}</div>
                <div className="preset-domain">{item.spec.domain.toUpperCase()}</div>
              </button>
            ))}
          </div>

          <div className="sandbox-box">
            <div className="section-label">Interactive Step Sandbox</div>
            <div className="sandbox-state">
              Node: <strong>{manualSnap.nodeId}</strong> (step {manualSnap.step})
            </div>
            <div className="sandbox-actions">
              {manualAvailable.map((tr) => (
                <button
                  key={tr.id}
                  className="btn-step"
                  onClick={() => {
                    const { next } = stepMachine(spec, manualSnap, tr.id);
                    setManualSnap(next);
                  }}
                >
                  {tr.event} -&gt; {tr.to}
                </button>
              ))}
              <button
                className="btn-ghost"
                onClick={() => setManualSnap(createInitialSnapshot(spec))}
              >
                Reset Sandbox
              </button>
            </div>
          </div>
        </aside>

        <main className="center-stage">
          <div className="spec-banner">
            <div>
              <h2>{spec.name}</h2>
              <p>{spec.description}</p>
            </div>
          </div>

          <GraphCanvas
            spec={spec}
            activeNodeId={currentTraceSnap.nodeId}
            highlightedTrace={effectiveTrace}
            highlightStep={traceStep}
            unreachableNodeIds={report.unreachableNodeIds}
            onMoveNode={handleMoveNode}
          />

          <div className="scrubber-bar">
            <div className="scrubber-controls">
              <button
                className="btn-ghost"
                onClick={() => {
                  setPlaying(false);
                  setTraceStep(0);
                }}
                disabled={!effectiveTrace}
              >
                |&lt;
              </button>
              <button
                className="btn-ghost"
                onClick={() => setTraceStep((s) => Math.max(0, s - 1))}
                disabled={!effectiveTrace || traceStep <= 0}
              >
                Prev
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  if (!effectiveTrace) return;
                  if (traceStep >= effectiveTrace.frames.length) setTraceStep(0);
                  setPlaying((p) => !p);
                }}
                disabled={!effectiveTrace}
              >
                {playing ? 'Pause Replay' : 'Replay Trace'}
              </button>
              <button
                className="btn-ghost"
                onClick={() =>
                  setTraceStep((s) =>
                    effectiveTrace ? Math.min(effectiveTrace.frames.length, s + 1) : 0
                  )
                }
                disabled={!effectiveTrace || traceStep >= (effectiveTrace?.frames.length ?? 0)}
              >
                Next
              </button>
            </div>
            <div className="scrubber-meta">
              {effectiveTrace ? (
                <span>
                  Step {traceStep} / {effectiveTrace.frames.length} — Node{' '}
                  <strong>{currentTraceSnap.nodeId}</strong>
                  {currentTraceSnap.lastEvent ? ` via ${currentTraceSnap.lastEvent}` : ' (Initial)'}
                </span>
              ) : (
                <span>No active trace selected</span>
              )}
            </div>
          </div>
        </main>

        <InspectorPanel
          spec={spec}
          preset={activePreset}
          report={report}
          activeTrace={effectiveTrace}
          activeStep={traceStep}
          onSelectTrace={(tr) => setSelectedTrace(tr)}
          onApplySuggestedFix={handleApplySuggestedFix}
          onUpdateTransition={handleUpdateTransition}
          onUpdateInvariant={handleUpdateInvariant}
          onOpenExport={() => setShowExport(true)}
        />
      </div>

      {showExport && <ExportModal spec={spec} onClose={() => setShowExport(false)} />}
    </div>
  );
}
export default App;
