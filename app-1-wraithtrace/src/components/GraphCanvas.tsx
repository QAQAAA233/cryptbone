import React, { useEffect, useRef } from 'react';
import { edgeShape, type CausalTrace, type NodeDef, type StateMachineSpec } from '@cryptbone/core';

/** Size of a state box, in map units. Edges start and end on its border. */
const NODE = { width: 140, height: 46 };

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
    const x = Math.max(NODE.width / 2, Math.min(660 - NODE.width / 2, point.x + active.dx));
    const y = Math.max(42, Math.min(318, point.y + active.dy));
    onMoveNode(active.nodeId, Math.round(x), Math.round(y));
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  };

  return (
    <div className="cb-canvas graph-frame">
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
          <marker id="arrow-dim" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" viewBox="0 0 8 8" refX="7" refY="4" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" className="cb-arrow" />
          </marker>
          <marker id="arrow-cyan" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" viewBox="0 0 8 8" refX="7" refY="4" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" className="cb-arrow cb-arrow--path" />
          </marker>
          <marker id="arrow-crimson" markerUnits="userSpaceOnUse" markerWidth="14" markerHeight="14" viewBox="0 0 8 8" refX="7" refY="4" orient="auto">
            <path d="M0,1 L7,4 L0,7 Z" className="cb-arrow cb-arrow--danger" />
          </marker>
          <pattern id="crypt-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" className="cb-map-grid" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="660" height="360" fill="url(#crypt-grid)" />

        {spec.transitions.map((tr) => {
          const from = nodeMap.get(tr.from);
          const to = nodeMap.get(tr.to);
          if (!from || !to) return null;

          const isActive = activeTransitionIds.has(tr.id);
          const edgeState = isActive ? (isTraceViolation ? 'danger' : 'path') : null;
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
          const border = Math.min((NODE.width / 2) / Math.abs(ux), (NODE.height / 2) / Math.abs(uy));
          const startX = from.x + ux * border;
          const startY = from.y + uy * border;
          const endX = to.x - ux * (border + 4);
          const endY = to.y - uy * (border + 4);
          const { control, label } = edgeShape({ x: startX, y: startY }, { x: endX, y: endY }, reverseExists, 24);

          const pathD =
            tr.from === tr.to
              ? `M ${from.x - 16} ${from.y - 22} C ${from.x - 36} ${from.y - 68}, ${from.x + 36} ${from.y - 68}, ${from.x + 16} ${from.y - 22}`
              : `M ${startX} ${startY} Q ${control.x} ${control.y} ${endX} ${endY}`;

          const labelX = tr.from === tr.to ? from.x : label.x;
          const labelY = tr.from === tr.to ? from.y - 58 : label.y;

          return (
            <g key={tr.id}>
              <path
                d={pathD}
                className={`cb-edge${edgeState ? ' cb-edge--' + edgeState + ' spectral-edge-active' : ''}`}
                markerEnd={marker}
              />
              <text
                x={labelX}
                y={labelY}
                textAnchor={tr.from === tr.to ? 'middle' : label.anchor}
                className={`cb-edge-label${edgeState ? ' cb-edge-label--' + edgeState : ''}`}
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

          const nodeClass = ['cb-node', 'graph-node',
            isGoal && 'cb-node--goal', isHazard && 'cb-node--hazard', isUnreachable && 'cb-node--sealed',
            isActive && 'cb-node--current', isActive && isTraceViolation && 'cb-node--alarm',
          ].filter(Boolean).join(' ');

          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              className={nodeClass}
              onPointerDown={event => beginDrag(event, node)}
            >
              {isActive && (
                <rect
                  x={-NODE.width / 2 - 4}
                  y={-NODE.height / 2 - 4}
                  width={NODE.width + 8}
                  height={NODE.height + 8}
                  rx={12}
                  className="cb-node-halo"
                />
              )}
              <rect
                x={-NODE.width / 2}
                y={-NODE.height / 2}
                width={NODE.width}
                height={NODE.height}
                rx={10}
                className="cb-node-body"
              />
              <text y={-2} textAnchor="middle" className="cb-node-title">
                {node.label}
              </text>
              <text y={14} textAnchor="middle" className="cb-node-tag">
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
