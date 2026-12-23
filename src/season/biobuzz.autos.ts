import type { AutoPlan, PathPoint, Timeline } from '../auto/plan';
import { boxCorners, corners, gap } from '../drive/shapes';
import type { RobotValues } from '../robot/profile';
import { FIELD, FLOWER, flowerCenter, FLOWERS, loadingZone, MATCH, obstacles, ROBOT, side } from './biobuzz';
import { touchesWall } from './biobuzz.referee';
import type { Alliance } from './types';

/** Turns a red plan into the same plan for blue. The field looks the same after half a turn. */
const turned = (p: PathPoint, a: Alliance): PathPoint => (a === 'red' ? p : {
  ...p, x: -p.x, y: -p.y, headingDegrees: (p.headingDegrees + 180) % 360,
  before: p.before && [-p.before[0], -p.before[1]], after: p.after && [-p.after[0], -p.after[1]],
});
const point = (x: number, y: number, headingDegrees: number, more: Partial<PathPoint> = {}): PathPoint =>
  ({ x, y, headingDegrees, before: null, after: null, power: 80, actions: [], ...more });

/**
 * Leaves the wall, launches the four pollen it starts with, and parks. The spot
 * to launch from fits the placeholder launcher, so check it with your own.
 */
export function exampleAuto(alliance: Alliance, length: number = ROBOT.startSize[0]): Pick<AutoPlan, 'name' | 'points'> {
  return {
    name: 'Tip and park',
    points: [
      point(-(FIELD.insideHalf - length / 2), 0, 0),
      point(-13, -52, 90, { before: [-18, -4], after: [-14, -2], actions: [{ kind: 'launch', count: 4 }] }),
      point(-56, 33, 90, { before: [4, -34] }),
    ].map((p) => turned(p, alliance)),
  };
}

/** A fresh plan with only a start. */
export function emptyAuto(alliance: Alliance, length: number = ROBOT.startSize[0]): PathPoint[] {
  return [turned(point(-(FIELD.insideHalf - length / 2), 0, 0), alliance)];
}

/** Problems a team should know about before running a plan. */
export function planWarnings({ alliance, points }: AutoPlan, timeline: Timeline, values: Readonly<RobotValues>): string[] {
  const list: string[] = [];
  const size = { length: values.length, width: values.width };
  const start = points[0]!;
  const shape = corners(start, size);
  const s = side(alliance);
  if (!touchesWall(start, size)) list.push('The robot has to touch the wall at the start (G304).');
  if (shape.some(([x]) => s * x < 0)) list.push("The robot has to start on your alliance's side (G304).");
  if (gap(shape, boxCorners(loadingZone(alliance))) < 0) list.push('The robot may not start in the loading zone (G304).');
  if (FLOWERS.some(({ turns }) => { const [x, y] = flowerCenter(turns); const r = FLOWER.halfWidth; return gap(shape, boxCorners({ x0: x - r, x1: x + r, y0: y - r, y1: y + r })) < -0.2; })) list.push('The robot may not start in a flower (G304).');

  const blocks = obstacles(values.height).map(boxCorners);
  let outside = -1;
  let hit = -1;
  let across = -1;
  for (const { kind, start: from, end, point } of timeline.blocks) {
    if (kind !== 'drive') continue;
    for (let t = from; t <= end; t += 0.05) {
      const robot = corners(timeline.poseAt(t), size);
      if (outside < 0 && robot.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > FIELD.insideHalf + 0.3)) outside = point;
      if (hit < 0 && blocks.some((b) => gap(robot, b) < -0.3)) hit = point;
      if (across < 0 && robot.some(([x]) => s * x < -1)) across = point;
    }
  }
  if (outside > 0) list.push(`The robot would hit the wall on the way to point ${outside}.`);
  if (hit > 0) list.push(`The robot would hit the hive frame or a flower on the way to point ${hit}.`);
  if (across > 0) list.push(`On the way to point ${across} the robot crosses to the other side. Touching an opponent or a ball there in auto is a major foul (G402).`);
  if (timeline.length > MATCH.autoSeconds) list.push(`This takes ${timeline.length.toFixed(1)} seconds, but auto is ${MATCH.autoSeconds}.`);
  let launched = 0;
  for (const { actions } of points) for (const a of actions) if (a.kind === 'launch') launched += a.count;
  const intake = points.some(({ actions }) => actions.some((a) => a.kind === 'intake' && a.on));
  if (!intake && launched > ROBOT.maxBallsHeld) list.push(`This launches ${launched} balls, but the robot starts with ${ROBOT.maxBallsHeld} and the intake is never on.`);
  return list;
}
