import React, { useMemo, useState } from 'react';
import {
  createInitialSnapshot,
  getAvailableTransitions,
  stepMachine,
  verifyMachine,
  type ExecutionSnapshot,
  type StateMachineSpec,
} from '@cryptbone/core';
import { CRYPT_LEVELS } from './levels';
import { CryptBoard } from './components/CryptBoard';
import { LevelStudio } from './components/LevelStudio';

export function App() {
  const [levelIdx, setLevelIdx] = useState(0);
  const [spec, setSpec] = useState<StateMachineSpec>(() =>
    structuredClone(CRYPT_LEVELS[0].spec)
  );
  const [history, setHistory] = useState<ExecutionSnapshot[]>(() => [
    createInitialSnapshot(CRYPT_LEVELS[0].spec),
  ]);
  const [showHint, setShowHint] = useState(false);

  const activeLevel = CRYPT_LEVELS[levelIdx];
  const currentSnap = history[history.length - 1];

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

  const available = useMemo(
    () => getAvailableTransitions(spec, currentSnap),
    [spec, currentSnap]
  );

  const hintTransitionId = useMemo(() => {
    if (!showHint || !report.shortestGoalTrace) return null;
    const stepIdx = currentSnap.step;
    const targetFrame = report.shortestGoalTrace.frames[stepIdx];
    return targetFrame?.lastTransitionId ?? null;
  }, [showHint, report.shortestGoalTrace, currentSnap.step]);

  const selectLevel = (idx: number) => {
    const nextSpec = structuredClone(CRYPT_LEVELS[idx].spec);
    setLevelIdx(idx);
    setSpec(nextSpec);
    setHistory([createInitialSnapshot(nextSpec)]);
    setShowHint(false);
  };

  const handleStep = (transitionId: string) => {
    const { next } = stepMachine(spec, currentSnap, transitionId);
    setHistory((prev) => [...prev, next]);
  };

  const handleUndo = () => {
    if (history.length <= 1) return;
    setHistory((prev) => prev.slice(0, -1));
  };

  const handleResetRun = () => {
    setHistory([createInitialSnapshot(spec)]);
  };

  const handleUpdateTransition = (id: string, patch: { guard?: string; effects?: string }) => {
    setSpec((prev) => ({
      ...prev,
      transitions: prev.transitions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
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
    setHistory([createInitialSnapshot(spec)]);
  };

  const currentNode = spec.nodes.find((n) => n.id === currentSnap.nodeId);
  const won = currentNode?.kind === 'goal';
  const lost = currentNode?.kind === 'hazard';

  return (
    <div className="crypt-shell">
      <header className="crypt-header">
        <div className="crypt-brand">
          <span className="crypt-badge">CryptBone // App 2</span>
          <h1>CryptCraft</h1>
          <span className="crypt-sub">Haunted Escape-Room &amp; Softlock-Proving Studio</span>
        </div>
        <div className="crypt-controls">
          <button className="btn-oracle" onClick={() => setShowHint((h) => !h)}>
            {showHint ? 'Hide Oracle Path' : 'Ask Softlock Oracle Hint'}
          </button>
          <button className="btn-ghost" onClick={handleUndo} disabled={history.length <= 1}>
            Undo Move
          </button>
          <button className="btn-ghost" onClick={handleResetRun}>
            Restart Level
          </button>
        </div>
      </header>

      <div className="crypt-grid">
        <aside className="level-sidebar">
          <div className="section-label">Crypt Campaigns</div>
          {CRYPT_LEVELS.map((lvl, idx) => (
            <button
              key={lvl.spec.id}
              className={`level-btn ${idx === levelIdx ? 'active' : ''}`}
              onClick={() => selectLevel(idx)}
            >
              <div>{lvl.spec.name}</div>
              <small>Par {lvl.parMoves} moves</small>
            </button>
          ))}

          <div className="hud-card">
            <div className="section-label">Explorer Inventory &amp; State</div>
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

        <main className="crypt-stage">
          <div className="level-banner">
            <div>
              <h2>{spec.name}</h2>
              <p>{activeLevel.subtitle}</p>
            </div>
            {won && <div className="win-pill">ESCAPED IN {currentSnap.step} MOVES!</div>}
            {lost && <div className="loss-pill">CLAIMED BY THE CRYPT!</div>}
          </div>

          <CryptBoard
            spec={spec}
            snapshot={currentSnap}
            availableTransitions={available}
            hintTransitionId={hintTransitionId}
            unreachableNodeIds={report.unreachableNodeIds}
            onStep={handleStep}
          />
        </main>

        <LevelStudio
          spec={spec}
          level={activeLevel}
          report={report}
          onUpdateTransition={handleUpdateTransition}
          onApplySoftlockFix={handleApplySoftlockFix}
        />
      </div>
    </div>
  );
}
export default App;
