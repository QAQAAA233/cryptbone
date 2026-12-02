import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createInitialSnapshot,
  DEFAULT_VERIFICATION_DEPTH,
  VERIFICATION_DEPTH_CHOICES,
  formatVerdict,
  getVerificationCoverage,
  getAvailableTransitions,
  stepMachine,
  verifyMachine,
  type ExecutionSnapshot,
  type StateMachineSpec,
} from '@cryptbone/core';
import { CRYPT_LEVELS } from './levels';
import { getCurrentOracleHint } from './current-oracle';
import { CryptBoard } from './components/CryptBoard';
import { LevelStudio } from './components/LevelStudio';

import { makeRunCheckpoint, persistBuiltInRunCheckpoint, restoreCampaignRun } from './run-checkpoint';
import { classifyPracticeRuleEdit, makeRunEvidence, practiceRulesAreComplete } from './run-evidence';
import { buildPlayedRunFacts } from './verdict-adapter';

// Keep the personal campaign intact during an opt-in review.
const inCleanReview = () => new URLSearchParams(window.location.search).has('fresh-review');
const runStorage = () => inCleanReview() ? window.sessionStorage : window.localStorage;
const runScopeLabel = () => inCleanReview() ? 'this review tab' : 'this browser';

function freshRun(levelIdx: number) {
  const spec = structuredClone(CRYPT_LEVELS[levelIdx].spec);
  return { levelIdx, spec, history: [createInitialSnapshot(spec)] };
}

function initialRun() {
  const initial = freshRun(0);
  try {
    const saved = restoreCampaignRun(runStorage(), CRYPT_LEVELS);
    if (saved.status === 'restored') {
      return { ...saved.run, restored: true, checkpoint: saved.checkpoint, notice: `Restored your last run from ${runScopeLabel()}.` };
    }
    return { ...initial, restored: false, checkpoint: saved.checkpoint, notice: saved.status === 'fresh'
      ? `Built-in runs can resume per level in ${runScopeLabel()}.`
      : 'Saved progress does not match this release. Started a fresh run.' };
  } catch {
    return { ...initial, restored: false, checkpoint: null, notice: 'Browser storage unavailable. This run stays in this tab.' };
  }
}

export function App() {
  const [initial] = useState(initialRun);
  const [levelIdx, setLevelIdx] = useState(initial.levelIdx);
  const [spec, setSpec] = useState<StateMachineSpec>(initial.spec);
  const [history, setHistory] = useState<ExecutionSnapshot[]>(initial.history);
  const [saveNotice, setSaveNotice] = useState(initial.notice);
  const [showHint, setShowHint] = useState(false);
  const [manualPractice, setManualPractice] = useState(false);
  const [ruleResetNotice, setRuleResetNotice] = useState(false);
  const hintedAction = useRef<HTMLButtonElement>(null);
  const stageHeading = useRef<HTMLHeadingElement>(null);
  const winResult = useRef<HTMLParagraphElement>(null);
  const rulesHeading = useRef<HTMLHeadingElement>(null);
  const doorHeading = useRef<HTMLHeadingElement>(null);
  const stuckUndo = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<'level' | 'win' | 'doors' | 'stuck' | 'resume' | 'replay' | null>(initial.restored ? 'resume' : null);
  const skipRestoreWrite = useRef(false);
  const observedCheckpoint = useRef(initial.checkpoint);
  const restoredOnSwitch = useRef(false);
  const [maxDepth, setMaxDepth] = useState<number>(DEFAULT_VERIFICATION_DEPTH);

  const activeLevel = CRYPT_LEVELS[levelIdx];
  const currentSnap = history[history.length - 1];
  const isBuiltInRun = useMemo(
    () => !manualPractice && makeRunCheckpoint(activeLevel, spec, history) !== null,
    [activeLevel, history, manualPractice, spec],
  );

  // Persist a committed move before a reload can race the paint. Never overwrite on initial view.
  useLayoutEffect(() => {
    if (levelIdx === initial.levelIdx && spec === initial.spec && history === initial.history) return;
    if (skipRestoreWrite.current) {
      skipRestoreWrite.current = false;
      return;
    }
    if (manualPractice) {
      setSaveNotice('Live edits are practice. Your built-in save is unchanged.');
      return;
    }
    try {
      const restored = restoredOnSwitch.current;
      restoredOnSwitch.current = false;
      const result = persistBuiltInRunCheckpoint(
        runStorage(), CRYPT_LEVELS, levelIdx, spec, history, observedCheckpoint.current,
      );
      if (result.status === 'saved') {
        observedCheckpoint.current = result.checkpoint;
        setSaveNotice(restored ? `Restored this level from ${runScopeLabel()}.` : `Progress kept in ${runScopeLabel()}.`);
      } else if (result.status === 'stale') {
        if (result.current.status === 'restored') {
          // Reconcile the view before accepting another move. Do not write this
          // recovery back: it was read from storage, not committed in this tab.
          skipRestoreWrite.current = true;
          observedCheckpoint.current = result.current.checkpoint;
          pendingFocus.current = 'doors';
          setSpec(result.current.run.spec);
          setHistory(result.current.run.history);
          setShowHint(false);
          setSaveNotice('A newer saved run was restored. The last action was not applied.');
        } else {
          setSaveNotice('Saved progress changed. This tab did not overwrite it. Reload to save again.');
        }
      } else {
        setSaveNotice('This run stays in this tab. Any previous built-in save is unchanged.');
      }
    } catch {
      setSaveNotice('Browser storage unavailable. This run stays in this tab.');
    }
  }, [history, initial, levelIdx, manualPractice, spec]);

  const rulesValid = useMemo(() => practiceRulesAreComplete(spec), [spec]);
  const report = useMemo(() => {
    try {
      if (!rulesValid) throw new Error('Unfinished rule');
      return verifyMachine(spec, { maxDepth });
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
  }, [spec, maxDepth, rulesValid]);
  const coverage = getVerificationCoverage(report);

  const available = useMemo(
    () => coverage !== 'invalid' ? getAvailableTransitions(spec, currentSnap) : [],
    [spec, currentSnap, coverage]
  );

  const oracle = useMemo(
    () => showHint && coverage !== 'invalid' ? getCurrentOracleHint(spec, currentSnap, maxDepth) : null,
    [spec, currentSnap, maxDepth, showHint, coverage],
  );
  const hintTransitionId = oracle?.status === 'found' ? oracle.transitionId : null;
  const hintEvent = available.find((t) => t.id === hintTransitionId)?.event;
  const hintMessage = oracle?.status === 'found'
    ? `Try ${hintEvent}. Safe route: ${oracle.remainingMoves} ${oracle.remainingMoves === 1 ? 'move' : 'moves'} from here.`
    : oracle?.status === 'goal'
      ? 'The exit is already reached.'
      : oracle?.status === 'blocked'
        ? isBuiltInRun
          ? 'No safe route from this position. Undo a move or restart.'
          : 'No safe route under these rules. Change a rule or return to the built-in run.'
        : oracle?.status === 'limit'
          ? `No safe route was proven within ${maxDepth} moves at the current search limit. Increase the limit or undo.`
          : oracle?.status === 'invalid'
            ? 'The oracle cannot verify these rules.'
            : null;

  // Announce and reveal the current action only when the user asks. Advancing
  // or refreshing the path while it stays open must not steal focus again.
  useLayoutEffect(() => {
    if (!showHint || !hintedAction.current) return;
    const button = hintedAction.current;
    button.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const rect = button.getBoundingClientRect();
    if (rect.top < top || rect.bottom > bottom) {
      button.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }, [showHint]);

  const selectLevel = (idx: number) => {
    if (idx === levelIdx) return; // Only Restart Level resets the current saved run.
    let next = freshRun(idx);
    restoredOnSwitch.current = false;
    observedCheckpoint.current = null;
    try {
      const saved = restoreCampaignRun(runStorage(), CRYPT_LEVELS, idx);
      observedCheckpoint.current = saved.checkpoint;
      if (saved.status === 'restored') {
        next = saved.run;
        restoredOnSwitch.current = true;
      }
    } catch {
      // Still allow play when browser storage is unavailable; the save notice reports it.
    }
    pendingFocus.current = 'level';
    setLevelIdx(idx);
    setManualPractice(false);
    setRuleResetNotice(false);
    setSpec(next.spec);
    setHistory(next.history);
    setShowHint(false);
  };

  const focusDoors = () => {
    doorHeading.current?.focus({ preventScroll: true });
    doorHeading.current?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  };

  const handleStep = (transitionId: string) => {
    if (!available.some(t => t.id === transitionId)) return;
    const { next } = stepMachine(spec, currentSnap, transitionId);
    if (spec.nodes.find(node => node.id === next.nodeId)?.kind === 'goal') {
      pendingFocus.current = 'win';
    } else if (getAvailableTransitions(spec, next).length === 0) {
      pendingFocus.current = 'stuck';
    } else {
      pendingFocus.current = 'doors';
    }
    setHistory((prev) => [...prev, next]);
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    setHistory((prev) => prev.slice(0, -1));
  };

  const handleUndoStuck = () => {
    pendingFocus.current = 'doors';
    handleUndo();
  };

  const handleResetRun = () => {
    setRuleResetNotice(false);
    if (won) {
      pendingFocus.current = 'replay';
      setShowHint(false);
    }
    setHistory([createInitialSnapshot(spec)]);
  };

  const handleReturnToBuiltIn = () => {
    let next = freshRun(levelIdx);
    let notice = 'Built-in rules restored. No saved run for this level; started at its entrance.';
    observedCheckpoint.current = null;
    try {
      const saved = restoreCampaignRun(runStorage(), CRYPT_LEVELS, levelIdx);
      observedCheckpoint.current = saved.checkpoint;
      if (saved.status === 'restored') {
        next = saved.run;
        notice = 'Built-in rules and your saved run restored.';
      } else if (saved.status === 'incompatible') {
        notice = 'Built-in rules restored. The previous save could not be read; started at the entrance.';
      }
    } catch {
      notice = 'Built-in rules restored. Browser storage is unavailable; started at the entrance.';
    }
    // Returning reads the existing checkpoint, never rewrites it or another level.
    skipRestoreWrite.current = true;
    pendingFocus.current = 'doors';
    setManualPractice(false);
    setRuleResetNotice(false);
    setSpec(next.spec);
    setHistory(next.history);
    setShowHint(false);
    setSaveNotice(notice);
  };

  const handleUpdateTransition = (id: string, patch: { guard?: string; effects?: string }) => {
    const target = spec.transitions.find(t => t.id === id);
    if (!target || (patch.guard === undefined || patch.guard === (target.guard ?? '')) &&
        (patch.effects === undefined || patch.effects === (target.effects ?? ''))) return;
    const edited = {
      ...spec,
      transitions: spec.transitions.map(t => t.id === id ? { ...t, ...patch } : t),
    };
    // Keep practice paused while a rule is unfinished. Only a valid edit can
    // invalidate earlier frames; no practice change writes the built-in save.
    if (classifyPracticeRuleEdit(edited, history) === 'incompatible') {
      setHistory([createInitialSnapshot(edited)]);
      setRuleResetNotice(true);
    }
    setManualPractice(true);
    setSpec(edited);
    setShowHint(false);
  };

  const handleApplySoftlockFix = () => {
    const fix = activeLevel.softlockShowcase;
    if (!fix) return;
    setSpec((prev) => ({
      ...prev,
      transitions: prev.transitions.map((t) =>
        t.id === fix.transitionId ? { ...t, guard: fix.newGuard } : t
      ),
    }));
    setRuleResetNotice(false);
    setHistory([createInitialSnapshot(spec)]);
  };

  const evidence = useMemo(
    () => makeRunEvidence(spec, history, isBuiltInRun ? 'built-in' : 'practice', { maxDepth, coverage }),
    [spec, history, isBuiltInRun, maxDepth, coverage],
  );
  // The file people download and the verdict they copy come from the same bytes.
  const evidenceFile = useMemo(() => evidence && {
    name: 'cryptcraft-' + evidence.levelId + '-' + evidence.runKind + '.json',
    json: JSON.stringify(evidence, null, 2) + '\n',
  }, [evidence]);
  const verdict = useMemo(
    () => evidenceFile && formatVerdict(buildPlayedRunFacts(evidenceFile.json, { maxDepth, fileName: evidenceFile.name })),
    [evidenceFile, maxDepth],
  );
  const downloadEvidence = () => {
    if (!evidenceFile) return;
    const url = URL.createObjectURL(new Blob([evidenceFile.json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = evidenceFile.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const currentNode = spec.nodes.find((n) => n.id === currentSnap.nodeId);
  const won = rulesValid && currentNode?.kind === 'goal';
  const lost = rulesValid && currentNode?.kind === 'hazard';
  const isBuiltInWin = won && isBuiltInRun;
  const nextLevel = CRYPT_LEVELS[levelIdx + 1];

  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === 'resume') {
      // Re-anchor the first input only after an accepted built-in checkpoint.
      // This does not select a door, replay a move, or apply Purify.
      if (document.activeElement !== document.body && document.activeElement !== document.documentElement) return;
      const next = won ? winResult.current : available.length === 0
        ? (stuckUndo.current ?? doorHeading.current)
        : doorHeading.current;
      if (!next) return;
      next.focus({ preventScroll: true });
      const box = next.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight) {
        next.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
    } else if (target === 'replay') {
      const doors = doorHeading.current;
      doors?.focus({ preventScroll: true });
      doors?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    } else if (target === 'win') winResult.current?.focus();
    else if (target === 'stuck') (stuckUndo.current ?? doorHeading.current)?.focus();
    else if (target === 'doors') focusDoors();
    else stageHeading.current?.focus();
  }, [available.length, history, levelIdx, won]);

  return (
    <div className="cb-shell">
      <header className="cb-header">
        <div className="cb-brand">
          <svg className="cb-sigil" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round"><path d="M4.5 21.5V10a7.5 7.5 0 0 1 15 0v11.5z" /><path d="M2.5 21.5h19" /><circle cx="12" cy="11" r="1.8" fill="currentColor" stroke="none" /><path d="M12 12.5v3.5" strokeWidth={2} /></svg>
          <span className="cb-badge">CryptBone // App 2</span>
          <h1 className="cb-title">CryptCraft</h1>
          <span className="cb-tagline">Haunted Escape-Room &amp; Softlock-Proving Studio</span>
        </div>
        <div className="game-start">
          <p id="crypt-start-instruction">Choose an unlocked door to escape.</p>
          <button type="button" className="game-start-action" aria-describedby="crypt-start-instruction"
            aria-controls="door-actions" onClick={focusDoors}>Go to the doors</button>
        </div>
        <div className="cb-toolbar">
          <button className="cb-btn cb-btn--soft" disabled={coverage === 'invalid'} onClick={() => setShowHint((h) => !h)}>
            {showHint ? 'Hide Oracle Path' : 'Ask Softlock Oracle Hint'}
          </button>
          <label className="cb-chip">
            Max search moves{' '}
            <select value={maxDepth} onChange={(e) => setMaxDepth(Number(e.currentTarget.value))}>
              {VERIFICATION_DEPTH_CHOICES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="cb-btn cb-btn--ghost" onClick={handleUndo} disabled={history.length <= 1}>
            Undo Move
          </button>
          <button className="cb-btn cb-btn--ghost" onClick={handleResetRun}>
            {isBuiltInRun ? 'Restart Level' : 'Restart with Current Rules'}
          </button>
          <button className="cb-btn cb-btn--ghost section-jump" type="button" aria-controls="level-rules"
            onClick={() => rulesHeading.current?.focus()}>
            Edit Level Rules
          </button>
        </div>
      </header>

      <div className="cb-grid">
        <aside className="cb-rail level-sidebar">
          <div className="cb-label">Crypt Campaigns</div>
          {CRYPT_LEVELS.map((lvl, idx) => (
            <button
              key={lvl.spec.id}
              className={`cb-item level-btn ${idx === levelIdx ? 'active' : ''}`}
              aria-current={idx === levelIdx ? 'step' : undefined}
              onClick={() => selectLevel(idx)}
            >
              <div>{lvl.spec.name}</div>
              <small>Par {lvl.parMoves} moves</small>
            </button>
          ))}

          <div className="cb-card hud-card">
            <div className="cb-label">Explorer Inventory &amp; State</div>
            <p className="run-save-status" role="status">{saveNotice}</p>
            <div className="hud-row">
              <span>Moves Taken</span>
              <strong>
                {currentSnap.step} (Par {activeLevel.parMoves})
              </strong>
            </div>
            {Object.entries(currentSnap.vars).map(([k, v]) => (
              <div key={k} className="hud-row">
                <span>{k}</span>
                <strong>{String(v)}</strong>
              </div>
            ))}
          </div>
        </aside>

        <main className="cb-stage">
          <div className="cb-stage-head level-banner">
            <div>
              <h2 ref={stageHeading} tabIndex={-1}>{spec.name}</h2>
              <p>{activeLevel.subtitle}</p>
            </div>
            {won && (
              <div className="win-actions">
                <p className={isBuiltInWin ? 'cb-status cb-status--ok win-pill' : 'cb-status cb-status--ok win-pill cb-status--warn practice-win'} ref={winResult} tabIndex={-1}>
                  {isBuiltInWin ? 'ESCAPED' : 'PRACTICE ESCAPE'} IN {currentSnap.step} MOVES{isBuiltInWin ? '!' : ' — NOT SAVED'}
                </p>
                {!isBuiltInWin && (
                  <p className="practice-win-note">
                    This escape does not count as a built-in clear. Use Return to Built-in Run below to leave the experiment.
                  </p>
                )}
                {isBuiltInWin && nextLevel && (
                  <button className="cb-btn cb-btn--ghost" onClick={() => selectLevel(levelIdx + 1)}>
                    Continue to {nextLevel.spec.name}
                  </button>
                )}
                {isBuiltInWin && (
                  <button type="button" className="cb-btn cb-btn--ghost" onClick={handleResetRun}>
                    Replay this level
                  </button>
                )}
              </div>
            )}
            {lost && <div className="cb-status cb-status--danger">CLAIMED BY THE CRYPT!</div>}
          </div>

          <CryptBoard
            spec={spec}
            rulesInvalid={coverage === 'invalid'}
            snapshot={currentSnap}
            availableTransitions={available}
            hintTransitionId={hintTransitionId}
            hintedActionRef={hintedAction}
            hintMessage={hintMessage}
            unreachableNodeIds={coverage === 'complete' ? report.unreachableNodeIds : []}
            actionHeadingRef={doorHeading}
            stuckUndoRef={stuckUndo}
            onUndoStuck={history.length > 1 ? handleUndoStuck : undefined}
            practiceEscape={won && !isBuiltInWin}
            onReturnToBuiltIn={isBuiltInRun ? undefined : handleReturnToBuiltIn}
            onStep={handleStep}
          />
        </main>

        <LevelStudio
          spec={spec}
          level={activeLevel}
          report={report}
          verdict={verdict}
          ruleResetNotice={ruleResetNotice}
          practicePaused={!rulesValid && history.length > 1}
          onDownloadEvidence={downloadEvidence}
          onUpdateTransition={handleUpdateTransition}
          onApplySoftlockFix={handleApplySoftlockFix}
          rulesHeadingRef={rulesHeading}
          onReturnToActions={() => doorHeading.current?.focus()}
        />
      </div>
    </div>
  );
}
export default App;
