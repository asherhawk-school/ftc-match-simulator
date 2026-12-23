import type { RobotPose, Vec2 } from '../season/types';
import { turnBetween } from './angles';
import { fieldToRobot, type DriveCommand } from './mecanum';
import type { Box } from './shapes';

/** The shortest way around a set of boxes, as points to drive through. Ends at `to`. */
export function route(from: Vec2, to: Vec2, boxes: readonly Box[], limit: number): Vec2[] {
  // A box that already covers the start or the goal cannot be kept clear of.
  const inside = ([x, y]: Vec2, b: Box) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
  const solid = boxes.filter((b) => !inside(from, b) && !inside(to, b));
  if (!solid.some((b) => crosses(from, to, b))) return [to];
  const nodes: Vec2[] = [from, to];
  for (const b of solid) {
    for (const x of [b.x0 - 0.1, b.x1 + 0.1]) {
      for (const y of [b.y0 - 0.1, b.y1 + 0.1]) {
        if (Math.abs(x) <= limit && Math.abs(y) <= limit && !solid.some((o) => inside([x, y], o))) nodes.push([x, y]);
      }
    }
  }
  const cost = nodes.map(() => Infinity);
  const back = nodes.map(() => -1);
  const done = nodes.map(() => false);
  cost[0] = 0;
  for (;;) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) if (!done[k] && cost[k]! < (i < 0 ? Infinity : cost[i]!)) i = k;
    if (i < 0) return [to]; // No way through. Push on, since robots in the way may move.
    if (i === 1) break;
    done[i] = true;
    for (let k = 1; k < nodes.length; k++) {
      if (done[k]) continue;
      const next = cost[i]! + Math.hypot(nodes[k]![0] - nodes[i]![0], nodes[k]![1] - nodes[i]![1]);
      if (next < cost[k]! && !solid.some((b) => crosses(nodes[i]!, nodes[k]!, b))) {
        cost[k] = next;
        back[k] = i;
      }
    }
  }
  const path: Vec2[] = [];
  for (let i = 1; i > 0; i = back[i]!) path.unshift(nodes[i]!);
  return path;
}

/** Whether a straight line goes through a box. */
export function crosses([ax, ay]: Vec2, [bx, by]: Vec2, { x0, x1, y0, y1 }: Box): boolean {
  let low = 0;
  let high = 1;
  for (const [a, d, min, max] of [[ax, bx - ax, x0, x1], [ay, by - ay, y0, y1]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (a <= min || a >= max) return false;
      continue;
    }
    const t0 = (min - a) / d;
    const t1 = (max - a) / d;
    low = Math.max(low, Math.min(t0, t1));
    high = Math.min(high, Math.max(t0, t1));
    if (low >= high) return false;
  }
  return true;
}

export function grow({ x0, x1, y0, y1 }: Box, by: number): Box {
  return { x0: x0 - by, x1: x1 + by, y0: y0 - by, y1: y1 + by };
}

export interface SteerLimits {
  /** Share of full power. */
  speed: number;
  topSpeed: number;
  /** Inches per second squared it can slow down by. */
  braking: number;
  /** The least power that turns the robot. */
  startTurn: number;
}

/** Drives toward the next point of a route, facing `headingDegrees`, and slows down for the last one. */
export function steer(pose: RobotPose, points: readonly Vec2[], headingDegrees: number, { speed, topSpeed, braking, startTurn }: SteerLimits): DriveCommand {
  const next = points[0]!;
  const dx = next[0] - pose.x;
  const dy = next[1] - pose.y;
  const here = Math.hypot(dx, dy);
  let distance = here;
  for (let i = 1; i < points.length; i++) distance += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  const wanted = Math.min(speed, Math.sqrt(2 * braking * distance) / topSpeed, 0.03 + distance * 0.05);
  const turn = turnBetween(pose.headingDegrees, headingDegrees);
  const share = here > 0.2 ? wanted / here : 0;
  // Below `startTurn` the wheels do not turn at all, so the last few degrees need a little extra.
  const spin = -Math.sign(turn) * Math.min(0.7 * Math.max(0.5, speed), startTurn + Math.abs(turn) / 80);
  return fieldToRobot(
    // Forward is +x and right is -y when the driver looks along +x.
    { forward: dx * share, strafe: -dy * share, turn: Math.abs(turn) < 0.7 ? 0 : spin },
    (pose.headingDegrees * Math.PI) / 180, 0,
  );
}
