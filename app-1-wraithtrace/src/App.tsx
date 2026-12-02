import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createInitialSnapshot,
  DEFAULT_VERIFICATION_DEPTH,
  VERIFICATION_DEPTH_CHOICES,
  getVerificationCoverage,
  getAvailableTransitions,
  stepMachine,
  validateEffects,
  validateExpr,
  verifyMachine,
  type CausalTrace,
  type StateMachineSpec,
} from '@cryptbone/core';
import { WRAITHTRACE_PRESETS } from './presets';
import { GraphCanvas } from './components/GraphCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { ExportModal } from './components/ExportModal';
import { MachineImportDialog } from './components/MachineImportDialog';
import type { MachineImport } from './machine_import';
import {
  makeReplayPoint, replayModelTag, replayScope, replayTraceKey, reportTraces,
  REPLAY_STORAGE_KEY, restoreReplayPoint,
} from './replay_checkpoint';

// A fresh review tab uses a separate browser storage area. If unavailable,
// writes fail through the same UI error path; never fall back to personal saves.
const inCleanReview = () => new URLSearchParams(window.location.search).has('fresh-review');
const replayStorage = () => inCleanReview() ? window.sessionStorage : window.localStorage;
const replayScopeLabel = () => inCleanReview() ? 'this review tab' : 'this browser';

function revealFocus(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
}

export function App() {
  const [presetIdx, setPresetIdx] = useState(0);
  const [spec, setSpec] = useState<StateMachineSpec>(() =>
    structuredClone(WRAITHTRACE_PRESETS[0].spec)
  );
  const [traceSelection, setTraceSelection] = useState<string | null>(null);
  const [position, setPosition] = useState<{scope: string; step: number} | null>(null);
  const [playing, setPlaying] = useState(false);
  const [manualSnap, setManualSnap] = useState(() =>
    createInitialSnapshot(WRAITHTRACE_PRESETS[0].spec)
  );
  const [exportMode, setExportMode] = useState<'verdict' | 'json' | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [presetChange, setPresetChange] = useState<{
    index: number; kind: 'reset' | 'switch'; trigger: HTMLButtonElement;
  } | null>(null);
  const presetDialog = useRef<HTMLDialogElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const traceReadout = useRef<HTMLDivElement>(null);
  const replayHeading = useRef<HTMLHeadingElement>(null);
  const suggestedFixButton = useRef<HTMLButtonElement>(null);
  const verificationStatus = useRef<HTMLDivElement>(null);
  const [maxDepth, setMaxDepth] = useState<number>(DEFAULT_VERIFICATION_DEPTH);

  // A write is based on the last bookmark actually read by this tab. Undefined means unreadable.
  const [bookmarkAtLoad] = useState<string | null | undefined>(() => {
    try { return replayStorage().getItem(REPLAY_STORAGE_KEY); } catch { return undefined; }
  });
  const seenBookmark = useRef(bookmarkAtLoad);
  const [saved, setSaved] = useState<boolean | null>(
    bookmarkAtLoad === undefined ? null : bookmarkAtLoad !== null,
  );
  const [replayMessage, setReplayMessage] = useState(saved === null
    ? 'Saved position could not be read. Use Resume saved position to retry before saving.'
    : `Save a built-in trace position in ${replayScopeLabel()}.`);
  const activePreset = WRAITHTRACE_PRESETS[presetIdx] ?? null;
  const model = useMemo(() => replayModelTag(spec), [spec]);
  const isBuiltIn = Boolean(activePreset && model === replayModelTag(activePreset.spec));
  // Replay tags intentionally ignore geometry. Leaving the editor must still protect the layout.
  const layoutChanged = Boolean(activePreset && spec.nodes.some((node, i) =>
    node.x !== activePreset.spec.nodes[i]?.x || node.y !== activePreset.spec.nodes[i]?.y
  ));
  const hasEditorEdits = !isBuiltIn || layoutChanged;
  const editedParts = isBuiltIn ? 'layout' : layoutChanged ? 'rules and layout' : 'rules';
  const discardTitle = isBuiltIn ? 'Discard layout changes?' :
    layoutChanged ? 'Discard edited rules and layout?' : 'Discard edited rules?';

  useEffect(() => {
    if (!hasEditorEdits) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [hasEditorEdits]);

  const rulesAreValid = useMemo(() =>
    spec.invariants.every(({ expr }) => validateExpr(expr).ok) &&
    spec.transitions.every(({ guard, effects }) =>
      validateExpr(guard ?? '').ok && validateEffects(effects ?? '').ok),
  [spec]);

  const report = useMemo(() => {
    if (rulesAreValid) {
      try {
        return verifyMachine(spec, { maxDepth });
      } catch {
        // A model that could not run has no verified results.
      }
    }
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
  }, [spec, maxDepth, rulesAreValid]);
  const coverage = getVerificationCoverage(report);
  const findings = report.invariantViolations.length + report.deadlockTraces.length;
  const issues = `${findings} ${findings === 1 ? 'issue' : 'issues'}`;

  const traces = useMemo(() => reportTraces(report), [report]);
  const effectiveTrace = traces.find(t => replayTraceKey(t) === traceSelection) ?? traces[0] ?? null;
  const scope = effectiveTrace ? replayScope(model, maxDepth, replayTraceKey(effectiveTrace)) : '';
  const length = effectiveTrace?.frames.length ?? 0;
  const traceStep = position?.scope === scope ? position.step : length;
  const setTraceStep = (next: number | ((old: number) => number)) => {
    setPosition(p => {
      const before = p?.scope === scope ? p.step : length;
      const value = typeof next === 'function' ? next(before) : next;
      return {scope,step:Math.max(0, Math.min(length,value))};
    });
  };

  useEffect(() => { setPlaying(false); }, [scope]);

  useEffect(() => {
    if (!playing || !effectiveTrace || presetChange) return;
    if (traceStep >= effectiveTrace.frames.length) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => setTraceStep((s) => s + 1), 650);
    return () => clearTimeout(timer);
  }, [playing, traceStep, effectiveTrace, presetChange]);

  const handleSelectPreset = (idx: number) => {
    const nextSpec = structuredClone(WRAITHTRACE_PRESETS[idx].spec);
    setPresetIdx(idx);
    setSpec(nextSpec);
    setTraceSelection(null);
    setPosition(null);
    setPlaying(false);
    setManualSnap(createInitialSnapshot(nextSpec));
  };

  useEffect(() => {
    const modal = presetDialog.current;
    if (!presetChange || !modal) return;
    modal.showModal();
    return () => modal.close();
  }, [presetChange]);

  const requestPresetChange = (index: number, kind: 'reset' | 'switch', trigger: HTMLButtonElement) => {
    if (!hasEditorEdits) handleSelectPreset(index);
    else setPresetChange({index, kind, trigger});
  };

  const finishPresetChange = (discard: boolean) => {
    if (!presetChange) return;
    setPresetChange(null);
    if (discard) handleSelectPreset(presetChange.index);
    requestAnimationFrame(() => {
      if (presetChange.trigger.isConnected) presetChange.trigger.focus({preventScroll: true});
    });
  };

  const closeImport = () => {
    setImportOpen(false);
    requestAnimationFrame(() => importButton.current?.focus({ preventScroll: true }));
  };
  const openImported = ({ spec: imported, presetIdx: idx }: MachineImport) => {
    setPresetIdx(idx);
    setSpec(imported);
    setTraceSelection(null);
    setPosition(null);
    setPlaying(false);
    setManualSnap(createInitialSnapshot(imported));
    closeImport();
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
    setTraceSelection(null);
    requestAnimationFrame(() => revealFocus(verificationStatus.current));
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
    setTraceSelection(null);
  };

  const handleUpdateInvariant = (id: string, expr: string) => {
    setSpec((prev) => ({
      ...prev,
      invariants: prev.invariants.map((inv) => (inv.id === id ? { ...inv, expr } : inv)),
    }));
    setTraceSelection(null);
  };

  const handleChooseTrace = (t: CausalTrace | null) => {
    const key = t ? replayTraceKey(t) : null;
    setTraceSelection(key);
    setPosition(null);
    setPlaying(false);
  };

  const inspectDraftCounterexample = (trace: CausalTrace) => {
    setExportMode(null);
    const key = replayTraceKey(trace);
    setTraceSelection(key);
    setPosition({ scope: replayScope(model, maxDepth, key), step: 0 });
    setPlaying(false);
    requestAnimationFrame(() => traceReadout.current?.focus());
  };

  const rememberBookmark = (raw: string | null) => {
    seenBookmark.current = raw;
    setSaved(raw !== null);
  };

  const bookmarkIsCurrent = () => {
    const current = replayStorage().getItem(REPLAY_STORAGE_KEY);
    if (seenBookmark.current !== undefined && current === seenBookmark.current) return true;
    setSaved(null);
    setReplayMessage('Saved position changed in another tab. No change was made. Use Resume saved position to check it before saving or forgetting.');
    return false;
  };

  const saveReplay = () => {
    if (!effectiveTrace || !activePreset || !isBuiltIn) return;
    const raw = makeReplayPoint(spec, activePreset.spec, maxDepth, effectiveTrace, traceStep);
    if (!raw) {
      setReplayMessage('This trace position cannot be saved.');
      return;
    }
    try {
      if (!bookmarkIsCurrent()) return;
      replayStorage().setItem(REPLAY_STORAGE_KEY, raw);
      rememberBookmark(raw);
      setReplayMessage(`Saved step ${traceStep} / ${length}. Use Resume saved position to continue in ${replayScopeLabel()}.`);
    } catch {
      setSaved(null);
      setReplayMessage('Browser storage is unavailable. No position was saved. Use Resume saved position to retry.');
    }
  };

  const resumeReplay = () => {
    if (!isBuiltIn) {
      setReplayMessage('Edited rules were preserved. Reset the preset explicitly before resuming.');
      return;
    }
    try {
      const raw = replayStorage().getItem(REPLAY_STORAGE_KEY);
      const restored = raw === null ? null : restoreReplayPoint(raw, WRAITHTRACE_PRESETS.map(p => p.spec));
      rememberBookmark(raw);
      if (!restored) {
        setReplayMessage(raw === null ? `No saved position in ${replayScopeLabel()}. Nothing changed.`
          : 'Saved position no longer matches a verified trace. Nothing changed; you can forget it.');
        return;
      }
      if (restored.spec.id !== spec.id) {
        if (layoutChanged) {
          setReplayMessage('Layout changes were preserved. Export Machine JSON or reset this scenario before resuming a different one.');
          return;
        }
        const next = structuredClone(restored.spec);
        setPresetIdx(WRAITHTRACE_PRESETS.findIndex(p => p.spec.id === next.id));
        setSpec(next);
        setManualSnap(createInitialSnapshot(next));
      }
      setMaxDepth(restored.depth);
      setTraceSelection(restored.key);
      setPosition({scope:replayScope(replayModelTag(restored.spec),restored.depth,restored.key),step:restored.step});
      setPlaying(false);
      setReplayMessage(`Resumed step ${restored.step}. Playback is paused.`);
    } catch {
      setSaved(null);
      setReplayMessage('Browser storage is unavailable. Nothing changed. Use Resume saved position to retry.');
    }
  };

  const forgetReplay = () => {
    try {
      if (!bookmarkIsCurrent()) return;
      replayStorage().removeItem(REPLAY_STORAGE_KEY);
      rememberBookmark(null);
      setReplayMessage('Saved position cleared. The current trace did not change.');
    } catch {
      setSaved(null);
      setReplayMessage('Browser storage is unavailable. No position was cleared. Use Resume saved position to retry.');
    }
  };

  const frames = effectiveTrace ? [effectiveTrace.initial, ...effectiveTrace.frames] : [];
  const currentTraceSnap =
    frames.length > 0
      ? frames[Math.min(traceStep, frames.length - 1)]
      : manualSnap;

  const manualAvailable = useMemo(
    () => coverage === 'invalid' ? [] : getAvailableTransitions(spec, manualSnap),
    [coverage, spec, manualSnap]
  );

  return (
    <div className="cb-shell app-shell">
      <header className="cb-header">
        <div className="cb-brand">
          <svg className="cb-sigil" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round"><path d="M12 2.5a7.5 7.5 0 0 0-7.5 7.5v11l2.5-1.8 2.5 1.8 2.5-1.8 2.5 1.8 2.5-1.8 2.5 1.8V10A7.5 7.5 0 0 0 12 2.5z" /><circle cx="9.4" cy="10" r="1.3" fill="currentColor" stroke="none" /><circle cx="14.6" cy="10" r="1.3" fill="currentColor" stroke="none" /><path d="M10.4 13.8c1 .7 2.2.7 3.2 0" /></svg>
          <span className="cb-badge">CryptBone // App 1</span>
          <h1 className="cb-title">WraithTrace</h1>
          <span className="cb-tagline">Protocol &amp; Workflow Poltergeist Exorcist</span>
        </div>
        <div className="game-start">
          <p id="specter-start-instruction">{findings > 0 && activePreset?.suggestedFix
            ? 'Step through a failure, then fix its guard.'
            : effectiveTrace ? 'Review the workflow one step at a time.' : 'Choose a scenario with a trace to replay.'}</p>
          {effectiveTrace && (
            <button type="button" className="game-start-action" aria-describedby="specter-start-instruction"
              aria-controls="specter-replay-heading" onClick={() => revealFocus(replayHeading.current)}>
              Go to replay controls
            </button>
          )}
        </div>
        <div className="cb-toolbar telemetry-strip">
          <div role="status" ref={verificationStatus} tabIndex={-1} className={`cb-status status-badge ${coverage !== 'complete' ? 'cb-status--warn' : report.isSound ? 'cb-status--ok' : 'cb-status--danger'}`}>
            {coverage === 'invalid' ? 'VERIFICATION NOT RUN'
              : coverage === 'partial'
                ? (findings ? `Partial search · ${issues} found` : 'Search limit reached · not verified')
                : report.isSound ? 'Purified · 0 poltergeists' : `Haunted · ${issues}`}
          </div>
          <label className="cb-chip">
            <span>Max search moves</span>
            <select value={maxDepth} onChange={(e) => {
              setTraceSelection(null);
              setPosition(null);
              setPlaying(false);
              setMaxDepth(Number(e.currentTarget.value));
            }}>
              {VERIFICATION_DEPTH_CHOICES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <div className="cb-chip">
            <span>States</span>
            <strong>{coverage === 'invalid' ? '—' : report.exploredStates}</strong>
          </div>
          <div className="cb-chip">
            <span>{coverage === 'complete' ? 'Reachable' : 'Observed'}</span>
            <strong>
              {coverage === 'invalid' ? '—' : `${report.reachableNodeIds.length}/${spec.nodes.length}`}
            </strong>
          </div>
          <div className="cb-chip">
            <span>Verify</span>
            <strong>{coverage === 'invalid' ? '—' : `${report.durationMs}ms`}</strong>
          </div>
          <button className="cb-btn cb-btn--ghost" onClick={event => requestPresetChange(presetIdx, 'reset', event.currentTarget)}>
            Reset Preset
          </button>
        </div>
      </header>

      <div className="cb-grid">
        <aside className="cb-rail preset-sidebar">
          <div className="cb-label">Haunted Scenarios</div>
          <div className="cb-list">
            {WRAITHTRACE_PRESETS.map((item, idx) => (
              <button
                key={item.spec.id}
                className={`cb-item ${idx === presetIdx ? 'active' : ''}`}
                onClick={event => requestPresetChange(idx, idx === presetIdx ? 'reset' : 'switch', event.currentTarget)}
              >
                <div className="preset-name">{item.spec.name}</div>
                <div className="cb-item-meta">{item.spec.domain.toUpperCase()}</div>
              </button>
            ))}
          </div>

          <div className="sandbox-box">
            <div className="cb-label">Interactive Step Sandbox</div>
            <div className="sandbox-state">
              Node: <strong>{manualSnap.nodeId}</strong> (step {manualSnap.step})
            </div>
            <div className="sandbox-actions">
              {manualAvailable.map((tr) => (
                <button
                  key={tr.id}
                  className="cb-btn cb-btn--mono btn-step"
                  onClick={() => {
                    const { next } = stepMachine(spec, manualSnap, tr.id);
                    setManualSnap(next);
                  }}
                >
                  {tr.event} → {tr.to}
                </button>
              ))}
              <button
                className="cb-btn cb-btn--ghost"
                onClick={() => setManualSnap(createInitialSnapshot(spec))}
              >
                Reset Sandbox
              </button>
            </div>
          </div>
        </aside>

        <main className="cb-stage">
          <div className="cb-stage-head">
            <div>
              <h2>{spec.name}</h2>
              <p>{spec.description}</p>
            </div>
            <button className="cb-btn cb-btn--ghost" type="button" ref={importButton}
              onClick={() => setImportOpen(true)}>Open machine JSON</button>
          </div>

          {hasEditorEdits && (
            <section id="unsaved-rules-notice" className="replay-bookmark" aria-label={isBuiltIn ? 'Unsaved layout changes' : 'Unsaved rule edits'}>
              <p role="status">{isBuiltIn ? 'Node positions' : layoutChanged ? 'Edited rules and node positions' : 'Edited rules'} are not saved by reload or exit. Export this machine as JSON to keep a copy.</p>
              <div className="bookmark-actions">
                <button className="cb-btn" type="button" onClick={() => setExportMode('json')}>
                  Export machine JSON
                </button>
              </div>
            </section>
          )}

          <GraphCanvas
            spec={spec}
            activeNodeId={currentTraceSnap.nodeId}
            highlightedTrace={effectiveTrace}
            highlightStep={traceStep}
            unreachableNodeIds={coverage === 'complete' ? report.unreachableNodeIds : []}
            onMoveNode={handleMoveNode}
          />

          <section className="cb-card scrubber-bar" aria-labelledby="specter-replay-heading">
            <h3 id="specter-replay-heading" ref={replayHeading} tabIndex={-1}>Counterexample Replay</h3>
            <div className="scrubber-controls">
              <button
                className="cb-btn cb-btn--ghost"
                aria-label="Jump to first step"
                onClick={() => {
                  setPlaying(false);
                  setTraceStep(0);
                }}
                disabled={!effectiveTrace}
              >
                |&lt;
              </button>
              <button
                className="cb-btn cb-btn--ghost"
                onClick={() => setTraceStep((s) => Math.max(0, s - 1))}
                disabled={!effectiveTrace || traceStep <= 0}
              >
                Prev
              </button>
              <button
                className="cb-btn cb-btn--primary"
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
                className="cb-btn cb-btn--ghost"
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
            <div className="scrubber-meta" ref={traceReadout} tabIndex={-1} aria-label="Trace position" role="status">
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
            {findings > 0 && activePreset?.suggestedFix && (
              <button type="button" className="cb-btn cb-btn--ghost scrubber-fix"
                onClick={() => revealFocus(suggestedFixButton.current)}>Locate suggested fix</button>
            )}
          </section>
          <section className="replay-bookmark" aria-label="Saved replay position">
            <div className="bookmark-actions">
              <button className="cb-btn" type="button" disabled={!effectiveTrace || !isBuiltIn || saved === null}
                onClick={saveReplay}>Save replay position</button>
              <button className="cb-btn cb-btn--ghost" type="button" disabled={saved === false}
                onClick={resumeReplay}>Resume saved position</button>
              <button className="cb-btn cb-btn--ghost" type="button" disabled={saved !== true}
                onClick={forgetReplay}>Forget saved position</button>
            </div>
            <p id="replay-bookmark-message" role="status">
              {replayMessage}
              {!isBuiltIn && ' Saving is available for unchanged built-in rules only.'}
            </p>
          </section>
        </main>

        <InspectorPanel
          spec={spec}
          preset={activePreset}
          report={report}
          activeTrace={effectiveTrace}
          activeStep={traceStep}
          onSelectTrace={handleChooseTrace}
          onApplySuggestedFix={handleApplySuggestedFix}
          suggestedFixButtonRef={suggestedFixButton}
          onUpdateTransition={handleUpdateTransition}
          onUpdateInvariant={handleUpdateInvariant}
          onOpenExport={() => setExportMode('verdict')}
        />
      </div>

      {presetChange && (
        <dialog ref={presetDialog} className="cb-modal modal-card machine-import" aria-labelledby="preset-change-title"
          aria-describedby="preset-change-detail" onCancel={event => { event.preventDefault(); finishPresetChange(false); }}>
          <div className="modal-header"><h3 id="preset-change-title">{discardTitle}</h3></div>
          <p id="preset-change-detail">
            {presetChange.kind === 'reset' ? 'Resetting this scenario' : 'Opening ' + WRAITHTRACE_PRESETS[presetChange.index].spec.name}
            {' replaces the ' + editedParts + ' currently in the editor. Keep editing to export your Machine JSON first.'}
          </p>
          <div className="modal-footer">
            <button className="cb-btn cb-btn--primary" type="button" style={{minHeight: 44}} autoFocus onClick={() => finishPresetChange(false)}>Keep editing</button>
            <button className="cb-btn" type="button" style={{minHeight: 44}} onClick={() => finishPresetChange(true)}>
              {presetChange.kind === 'reset' ? 'Discard edits and reset' : 'Discard edits and switch'}
            </button>
          </div>
        </dialog>
      )}
      {importOpen && <MachineImportDialog currentSpec={spec} onClose={closeImport} onConfirm={openImported} />}
      {exportMode && <ExportModal spec={spec} initialFormat={exportMode}
        localReport={report} maxDepth={maxDepth} onInspectCounterexample={inspectDraftCounterexample}
        onClose={() => setExportMode(null)} />}
    </div>
  );
}
export default App;
