import React, { useEffect, useRef } from 'react';
import type { CausalTrace, NodeDef, StateMachineSpec } from '@cryptbone/core';

interface GraphCanvasProps {
  spec: StateMachineSpec;
  activeNodeId: string;
  highlightedTrace: CausalTrace | null;
  highlightStep: number;
  unreachableNodeIds: string[];
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onSelectNode?: (nodeId: string) => void;
}

export const GraphCanvas: React.FC<GraphCanvasProps> = ({
  spec,
  activeNodeId,
  highlightedTrace,
  highlightStep,
  unreachableNodeIds,
  onMoveNode,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<{ nodeId: string; pointer: number; dx: number; dy: number } | null>(null);

  useEffect(() => {
    const graph = svgRef.current;
    if (!graph) return;
    // Chromium can ignore touch-action on SVG <g>. A non-passive listener
    // on this canvas cancels native panning only for a node-origin touch.
    const stopNodePan = (event: TouchEvent) => {
      if (event.touches.length === 1 && event.cancelable &&
          (drag.current || (event.target instanceof Element && event.target.closest('.graph-node')))) {
        event.preventDefault();
      }
    };
    graph.addEventListener('touchstart', stopNodePan, { passive: false });
    graph.addEventListener('touchmove', stopNodePan, { passive: false });
    return () => {
      graph.removeEventListener('touchstart', stopNodePan);
      graph.removeEventListener('touchmove', stopNodePan);
    };
  }, []);

  const nodeMap = new Map<string, NodeDef>(spec.nodes.map((n) => [n.id, n]));
  const traceFrames = highlightedTrace
    ? [highlightedTrace.initial, ...highlightedTrace.frames.slice(0, highlightStep)]
    : [];
  const activeTransitionIds = new Set(
    traceFrames.map((f) => f.lastTransitionId).filter(Boolean) as string[]
  );
  const isTraceViolation =
    highlightedTrace &&
    (highlightedTrace.status === 'invariant_violated' || highlightedTrace.status === 'deadlock');

  function graphPoint(clientX: number, clientY: number) {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
  }

  const beginDrag = (event: React.PointerEvent<SVGGElement>, node: NodeDef) => {
    const svg = svgRef.current;
    if (event.button !== 0 || drag.current || !svg) return;
    const point = graphPoint(event.clientX, event.clientY);
    if (!point) return;
    try { svg.setPointerCapture(event.pointerId); } catch { return; }
    // Preserve the point where the node was grabbed; do not snap its center
    // to the finger. Re-read the SVG transform after resize or rotation.
    drag.current = { nodeId: node.id, pointer: event.pointerId, dx: node.x - point.x, dy: node.y - point.y };
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const point = graphPoint(event.clientX, event.clientY);
    if (!point) return;
    const x = Math.max(48, Math.min(610, point.x + active.dx));
    const y = Math.max(42, Math.min(318, point.y + active.dy));
    onMoveNode(active.nodeId, Math.round(x), Math.round(y));
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  };

  return (
    <div className="graph-frame">
      <svg
        ref={svgRef}
        viewBox="0 0 660 360"
        className="graph-svg"
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        <defs>
          <marker id="arrow-dim" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" fill="#52607a" />
          </marker>
          <marker id="arrow-cyan" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" fill="#38f2d2" />
          </marker>
          <marker id="arrow-crimson" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" fill="#ff4d6d" />
          </marker>
          <pattern id="crypt-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="660" height="360" fill="url(#crypt-grid)" />

        {spec.transitions.map((tr, idx) => {
          const from = nodeMap.get(tr.from);
          const to = nodeMap.get(tr.to);
          if (!from || !to) return null;

          const isActive = activeTransitionIds.has(tr.id);
          const stroke = isActive ? (isTraceViolation ? '#ff4d6d' : '#38f2d2') : '#475569';
          const marker = isActive
            ? isTraceViolation
              ? 'url(#arrow-crimson)'
              : 'url(#arrow-cyan)'
            : 'url(#arrow-dim)';

          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ux = dx / dist;
          const uy = dy / dist;

          // Curve offset so parallel/reverse edges never overlap invisibly
          const reverseExists = spec.transitions.some(
            (other) => other.from === tr.to && other.to === tr.from
          );
          const curve = tr.from === tr.to ? 38 : reverseExists ? 24 : 0;
          const nx = -uy * curve;
          const ny = ux * curve;

          const startX = from.x + ux * 36;
          const startY = from.y + uy * 22;
          const endX = to.x - ux * 38;
          const endY = to.y - uy * 24;
          const midX = (startX + endX) / 2 + nx;
          const midY = (startY + endY) / 2 + ny;

          const pathD =
            tr.from === tr.to
              ? `M ${from.x - 16} ${from.y - 22} C ${from.x - 36} ${from.y - 68}, ${from.x + 36} ${from.y - 68}, ${from.x + 16} ${from.y - 22}`
              : `M ${startX} ${startY} Q ${midX} ${midY} ${endX} ${endY}`;

          const labelX = tr.from === tr.to ? from.x : midX;
          const labelY = tr.from === tr.to ? from.y - 58 : midY - 6 + (idx % 2 === 0 ? -4 : 8);

          return (
            <g key={tr.id}>
              <path
                d={pathD}
                fill="none"
                stroke={stroke}
                strokeWidth={isActive ? 2.6 : 1.5}
                strokeDasharray={isActive ? '6 4' : undefined}
                className={isActive ? 'spectral-edge-active' : undefined}
                markerEnd={marker}
              />
              <text
                x={labelX}
                y={labelY}
                textAnchor="middle"
                className={`edge-label ${isActive ? 'edge-label-active' : ''}`}
              >
                {tr.event}
              </text>
            </g>
          );
        })}

        {spec.nodes.map((node) => {
          const isActive = node.id === activeNodeId;
          const isInitial = node.id === spec.initialNodeId;
          const isUnreachable = unreachableNodeIds.includes(node.id);
          const isGoal = node.kind === 'goal';
          const isHazard = node.kind === 'hazard';

          let fill = '#151926';
          let border = '#334155';
          if (isGoal) {
            fill = '#0f2926';
            border = '#2dd4bf';
          } else if (isHazard) {
            fill = '#2b131b';
            border = '#fb7185';
          }
          if (isActive) {
            border = isTraceViolation ? '#ff4d6d' : '#38f2d2';
          }

          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              className="graph-node"
              onPointerDown={event => beginDrag(event, node)}
            >
              {isActive && (
                <rect
                  x={-58}
                  y={-27}
                  width={116}
                  height={54}
                  rx={12}
                  fill="none"
                  stroke={isTraceViolation ? 'rgba(255,77,109,0.55)' : 'rgba(56,242,210,0.55)'}
                  strokeWidth={4}
                />
              )}
              <rect
                x={-54}
                y={-23}
                width={108}
                height={46}
                rx={10}
                fill={fill}
                stroke={border}
                strokeWidth={isActive ? 2.4 : 1.5}
                strokeDasharray={isUnreachable ? '4 3' : undefined}
              />
              <text y={-2} textAnchor="middle" className="node-title">
                {node.label}
              </text>
              <text y={14} textAnchor="middle" className="node-subtitle">
                {isInitial ? 'START' : isGoal ? 'GOAL' : isHazard ? 'HAZARD' : node.id}
                {isUnreachable ? ' (DEAD)' : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
