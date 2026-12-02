interface Point {
  x: number;
  y: number;
}

export interface EdgeShape {
  /** Control point of the quadratic curve between the two nodes. */
  control: Point;
  label: Point & { anchor: 'start' | 'middle' | 'end' };
}

/**
 * Shape of one transition on a machine map. A pair of opposite transitions bends apart. The label sits on the
 * outside of the curve, so it covers neither its own line nor the other half of the pair.
 */
export function edgeShape(from: Point, to: Point, hasReverse: boolean, bend = 26): EdgeShape {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const steep = Math.abs(dx) < Math.abs(dy) * 0.4;
  // One side of the edge. A single edge uses its upper side, or the left one when it is steep. Half of a pair
  // uses the side it bends to.
  let side = { x: -dy / length, y: dx / length };
  const flip = hasReverse ? steep : steep ? side.x > 0 : side.y > 0;
  if (flip) side = { x: -side.x, y: -side.y };
  const reach = hasReverse ? bend : 0;
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  // The curve only reaches half way to its control point.
  const crest = { x: middle.x + (side.x * reach) / 2, y: middle.y + (side.y * reach) / 2 };
  return {
    control: { x: middle.x + side.x * reach, y: middle.y + side.y * reach },
    label: {
      x: crest.x + side.x * 7,
      y: crest.y + side.y * 7 + (side.y < -0.5 ? 0 : side.y > 0.5 ? 7 : 3),
      anchor: Math.abs(side.x) < 0.3 ? 'middle' : side.x > 0 ? 'start' : 'end',
    },
  };
}
