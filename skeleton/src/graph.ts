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
 * Shape of one transition on a machine map. A pair of opposite transitions bends apart, and on a steep edge
 * the two labels sit outside the pair instead of on top of each other.
 */
export function edgeShape(from: Point, to: Point, hasReverse: boolean, bend = 26): EdgeShape {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const side = hasReverse ? bend : 0;
  const offset = { x: (-dy / length) * side, y: (dx / length) * side };
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const control = { x: middle.x + offset.x, y: middle.y + offset.y };
  if (Math.abs(dx) < Math.abs(dy) * 0.4) {
    // Beside a steep edge, clear of its line. The curve itself only reaches half way to its control point.
    const right = offset.x > 0;
    return { control, label: { x: middle.x + offset.x / 2 + (right ? 7 : -7), y: middle.y + 3, anchor: right ? 'start' : 'end' } };
  }
  return { control, label: { x: control.x, y: control.y - 6, anchor: 'middle' } };
}
