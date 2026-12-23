import type { Vec2 } from './types';

/** Points around a circle. The points sit on the circle itself. */
export function circle(radius: number, center: Vec2 = [0, 0], segments = 48): Vec2[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return [center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)] as const;
  });
}

/** Rounds the corners of a convex outline without moving its flat sides. */
export function roundCorners(points: readonly Vec2[], radius: number, steps = 6): Vec2[] {
  const out: Vec2[] = [];
  points.forEach((corner, i) => {
    const before = points[(i + points.length - 1) % points.length]!;
    const after = points[(i + 1) % points.length]!;
    const start = towards(corner, before, radius);
    const end = towards(corner, after, radius);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const a = (1 - t) ** 2;
      const b = 2 * t * (1 - t);
      const c = t ** 2;
      out.push([
        a * start[0] + b * corner[0] + c * end[0],
        a * start[1] + b * corner[1] + c * end[1],
      ]);
    }
  });
  return out;
}

function towards(from: Vec2, to: Vec2, distance: number): Vec2 {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  const d = Math.min(distance, length / 2) / length;
  return [from[0] + dx * d, from[1] + dy * d];
}
