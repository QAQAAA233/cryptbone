import React from 'react';
import type { ExecutionSnapshot, StateMachineSpec, TransitionDef } from '@cryptbone/core';

interface CryptBoardProps {
  spec: StateMachineSpec;
  rulesInvalid: boolean;
  snapshot: ExecutionSnapshot;
  availableTransitions: TransitionDef[];
  hintTransitionId: string | null;
  hintedActionRef: React.Ref<HTMLButtonElement>;
  hintMessage: string | null;
  unreachableNodeIds: string[];
  actionHeadingRef: React.Ref<HTMLHeadingElement>;
  stuckUndoRef: React.Ref<HTMLButtonElement>;
  onUndoStuck?: () => void;
  practiceEscape: boolean;
  onReturnToBuiltIn?: () => void;
  onStep: (transitionId: string) => void;
}

export const CryptBoard: React.FC<CryptBoardProps> = ({
  spec,
  rulesInvalid,
  snapshot,
  availableTransitions,
  hintTransitionId,
  hintedActionRef,
  hintMessage,
  unreachableNodeIds,
  actionHeadingRef,
  stuckUndoRef,
  onUndoStuck,
  practiceEscape,
  onReturnToBuiltIn,
  onStep,
}) => {
  const nodeMap = new Map(spec.nodes.map((n) => [n.id, n]));
  const enabledIds = new Set(availableTransitions.map((t) => t.id));

  return (
    <div className="crypt-board-wrap">
      <svg viewBox="0 0 660 360" className="crypt-svg">
        <defs>
          <radialGradient id="torch-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(251, 191, 36, 0.35)" />
            <stop offset="100%" stopColor="rgba(251, 191, 36, 0)" />
          </radialGradient>
        </defs>
        <rect width="660" height="360" fill="#09070e" />

        {spec.transitions.map((tr) => {
          const from = nodeMap.get(tr.from);
          const to = nodeMap.get(tr.to);
          if (!from || !to) return null;
          const isEnabled = enabledIds.has(tr.id);
          const isHint = tr.id === hintTransitionId;
          const reverseExists = spec.transitions.some(
            (other) => other.from === tr.to && other.to === tr.from
          );
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const dist = Math.hypot(dx, dy) || 1;
          const curve = reverseExists ? 26 : 0;
          const midX = (from.x + to.x) / 2 + (-dy / dist) * curve;
          const midY = (from.y + to.y) / 2 + (dx / dist) * curve;
          const pathD = `M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`;
          return (
            <g key={tr.id}>
              <path
                d={pathD}
                fill="none"
                stroke={isHint ? '#38f2d2' : isEnabled ? '#f59e0b' : '#2e293d'}
                strokeWidth={isHint ? 3.5 : isEnabled ? 2.4 : 1.5}
                strokeDasharray={isHint ? '7 4' : isEnabled ? undefined : '4 4'}
              />
              <text
                x={midX}
                y={midY - 6}
                textAnchor="middle"
                className={`corridor-label ${isHint ? 'hint' : isEnabled ? 'open' : ''}`}
              >
                {tr.event}
              </text>
            </g>
          );
        })}

        {spec.nodes.map((node) => {
          const isPlayerHere = node.id === snapshot.nodeId;
          const isGoal = node.kind === 'goal';
          const isHazard = node.kind === 'hazard';
          const isUnreachable = unreachableNodeIds.includes(node.id);

          return (
            <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
              {isPlayerHere && <circle r={44} fill="url(#torch-glow)" />}
              <rect
                x={-56}
                y={-26}
                width={112}
                height={52}
                rx={12}
                fill={
                  isGoal ? '#122923' : isHazard ? '#2c1219' : isPlayerHere ? '#231b35' : '#151220'
                }
                stroke={
                  isPlayerHere
                    ? '#fbbf24'
                    : isGoal
                      ? '#38f2d2'
                      : isHazard
                        ? '#fb7185'
                        : '#3e3556'
                }
                strokeWidth={isPlayerHere ? 2.6 : 1.5}
                strokeDasharray={isUnreachable ? '4 3' : undefined}
              />
              <text y={-2} textAnchor="middle" className="room-title">
                {node.label}
              </text>
              <text y={14} textAnchor="middle" className="room-tag">
                {isPlayerHere
                  ? 'PLAYER HERE'
                  : isGoal
                    ? 'ESCAPE EXIT'
                    : isHazard
                      ? 'CURSED TRAP'
                      : isUnreachable
                        ? 'SEALED OFF'
                        : 'CHAMBER'}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="action-bar">
        <h3 id="door-actions" ref={actionHeadingRef} tabIndex={-1} className="action-title section-target">
          Available Doors &amp; Actions
        </h3>
        <p className="oracle-status" id="oracle-status" role="status" hidden={!hintMessage}>{hintMessage}</p>
        {onReturnToBuiltIn && (
          <div className="practice-recovery">
            <button className="btn-ghost section-jump" type="button" onClick={onReturnToBuiltIn}
              aria-describedby="built-in-return-help">
              Return to Built-in Run
            </button>
            <p id="built-in-return-help">
              Discards this unsaved experiment. Resumes your saved run for this level, or starts at its entrance.
            </p>
          </div>
        )}
        <div className="action-buttons">
          {rulesInvalid ? (
            <span className="stuck-msg">Unfinished rules. Finish editing before taking another door.</span>
          ) : availableTransitions.length === 0 ? (
            nodeMap.get(snapshot.nodeId)?.kind === 'goal' ? (
              <span className="stuck-msg">
                {practiceEscape ? 'Practice ended at the exit. No clear was saved.' : 'You escaped the Crypt!'}
              </span>
            ) : (
              <div className="stuck-recovery">
                <span className="stuck-msg" id="stuck-result">SOFTLOCKED — No unlocked doors remain from here.</span>
                {onUndoStuck && (
                  <button type="button" ref={stuckUndoRef} className="btn-ghost section-jump"
                    aria-describedby="stuck-result" onClick={onUndoStuck}>Undo Last Move</button>
                )}
              </div>
            )
          ) : (
            availableTransitions.map((tr) => (
              <button
                key={tr.id}
                className={`door-btn ${tr.id === hintTransitionId ? 'hinted' : ''}`}
                ref={tr.id === hintTransitionId ? hintedActionRef : undefined}
                aria-describedby={tr.id === hintTransitionId ? 'oracle-status' : undefined}
                onClick={() => onStep(tr.id)}
              >
                {tr.event} -&gt; {nodeMap.get(tr.to)?.label ?? tr.to}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
