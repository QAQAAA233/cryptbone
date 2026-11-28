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
    <div className="cb-canvas crypt-board-wrap">
      <svg viewBox="0 0 660 360" className="crypt-svg">
        <defs>
          <radialGradient id="torch-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--cb-accent)" stopOpacity="0.4" />
            <stop offset="100%" stopColor="var(--cb-accent)" stopOpacity="0" />
          </radialGradient>
          <pattern id="crypt-flagstones" width="44" height="30" patternUnits="userSpaceOnUse">
            <path d="M0 0H44M0 15H44M22 0V15M0 15V30M44 15V30" fill="none" className="cb-map-grid" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="660" height="360" fill="url(#crypt-flagstones)" />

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
                className={`cb-edge cb-edge--${isHint ? 'path' : isEnabled ? 'open' : 'sealed'}`}
              />
              <text
                x={midX}
                y={midY - 6}
                textAnchor="middle"
                className={`cb-edge-label${isHint ? ' cb-edge-label--path' : isEnabled ? ' cb-edge-label--open' : ''}`}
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
            <g key={node.id} transform={`translate(${node.x}, ${node.y})`} className={['cb-node',
              isGoal && 'cb-node--goal', isHazard && 'cb-node--hazard', isUnreachable && 'cb-node--sealed',
              isPlayerHere && 'cb-node--current'].filter(Boolean).join(' ')}>
              {isPlayerHere && <circle r={56} className="player-torch" />}
              <rect
                x={-56}
                y={-26}
                width={112}
                height={52}
                rx={12}
                className="cb-node-body"
              />
              <text y={-2} textAnchor="middle" className="cb-node-title">
                {node.label}
              </text>
              <text y={14} textAnchor="middle" className="cb-node-tag">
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
        <h3 id="door-actions" ref={actionHeadingRef} tabIndex={-1} className="cb-label action-title section-target">
          Available Doors &amp; Actions
        </h3>
        <p className="oracle-status" id="oracle-status" role="status" hidden={!hintMessage}>{hintMessage}</p>
        {onReturnToBuiltIn && (
          <div className="practice-recovery">
            <button className="cb-btn cb-btn--ghost section-jump" type="button" onClick={onReturnToBuiltIn}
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
              <span className="escaped-msg">
                {practiceEscape ? 'Practice ended at the exit. No clear was saved.' : 'You escaped the Crypt!'}
              </span>
            ) : (
              <div className="stuck-recovery">
                <span className="stuck-msg" id="stuck-result">SOFTLOCKED — No unlocked doors remain from here.</span>
                {onUndoStuck && (
                  <button type="button" ref={stuckUndoRef} className="cb-btn cb-btn--ghost section-jump"
                    aria-describedby="stuck-result" onClick={onUndoStuck}>Undo Last Move</button>
                )}
              </div>
            )
          ) : (
            availableTransitions.map((tr) => (
              <button
                key={tr.id}
                className={`cb-btn cb-btn--mono door-btn ${tr.id === hintTransitionId ? 'hinted' : ''}`}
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
