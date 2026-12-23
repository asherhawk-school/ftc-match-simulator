import type { RobotPose, Vec2 } from '../season/types';

export interface Size {
  length: number;
  width: number;
}
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The four corners of a robot seen from above, in order around it. */
export function corners({ x, y, headingDegrees }: RobotPose, { length, width }: Size): Vec2[] {
  const h = (headingDegrees * Math.PI) / 180;
  const cos = Math.cos(h);
  const sin = Math.sin(h);
  return ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([f, l]) => {
    const forward = (f * length) / 2;
    const left = (l * width) / 2;
    return [x + forward * cos - left * sin, y + forward * sin + left * cos];
  });
}

export const boxCorners = ({ x0, x1, y0, y1 }: Box): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** How far apart two boxes that may be turned are, measured along their own sides. Below 0 they overlap. */
export function gap(a: readonly Vec2[], b: readonly Vec2[]): number {
  let widest = -Infinity;
  for (const shape of [a, b]) {
    for (const [i, j] of [[0, 1], [1, 2]] as const) {
      const dx = shape[j]![0] - shape[i]![0];
      const dy = shape[j]![1] - shape[i]![1];
      const length = Math.hypot(dx, dy) || 1;
      let [aLow, aHigh, bLow, bHigh] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [x, y] of a) { const v = (x * dx + y * dy) / length; aLow = Math.min(aLow, v); aHigh = Math.max(aHigh, v); }
      for (const [x, y] of b) { const v = (x * dx + y * dy) / length; bLow = Math.min(bLow, v); bHigh = Math.max(bHigh, v); }
      widest = Math.max(widest, bLow - aHigh, aLow - bHigh);
    }
  }
  return widest;
}
