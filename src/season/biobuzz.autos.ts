import type { Action, AutoPlan, PathPoint, Timeline } from '../auto/plan';
import { boxCorners, corners, gap } from '../drive/shapes';
import { airDrag } from '../physics/balls';
import { flightPath } from '../robot/flight';
import { placeholderProfile, type RobotValues } from '../robot/profile';
import { BALL, FIELD, FLOWER, flowerCenter, FLOWERS, HIVE_START, loadingZone, MATCH, obstacles, ROBOT, side } from './biobuzz';
import { entersCell, raisedOpening, touchesWall, type HiveEnd } from './biobuzz.referee';
import type { Alliance } from './types';

/** Turns a red plan into the same plan for blue. The field looks the same after half a turn. */
const turned = (p: PathPoint, a: Alliance): PathPoint => (a === 'red' ? p : {
  ...p, x: -p.x, y: -p.y, headingDegrees: (p.headingDegrees + 180) % 360,
  before: p.before && [-p.before[0], -p.before[1]], after: p.after && [-p.after[0], -p.after[1]],
});
const point = (x: number, y: number, headingDegrees: number, more: Partial<PathPoint> = {}): PathPoint =>
  ({ x, y, headingDegrees, before: null, after: null, power: 80, actions: [], ...more });

/** Degrees from the front of the robot to its intake: front, back, left, right. */
const INTAKE_ANGLE = [0, 180, 90, 270] as const;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Where a red robot should stand to launch: `usual` if its launcher scores from
 * there, or else the middle of the stretch it does score from, in the same
 * direction from the hive. Gives `usual` back if no spot works.
 */
function launchSpot(usual: readonly [number, number, number], up: HiveEnd, v: Readonly<RobotValues>): [number, number, number] {
  const drag = airDrag(BALL.pollenDiameter / 2, v.pollenWeight);
  const scores = ([x, y, h]: readonly [number, number, number]) => {
    const [cos, sin] = [Math.cos(rad(h)), Math.sin(rad(h))];
    const flat = v.launchSpeed * Math.cos(rad(v.launchAngle));
    const from = [x + v.launchForward * cos, y + v.launchForward * sin, v.launchHeight] as const;
    return entersCell(flightPath(from, [flat * cos, flat * sin, v.launchSpeed * Math.sin(rad(v.launchAngle))], drag), BALL.pollenDiameter / 2, 'red', up);
  };
  const [x, y, h] = usual;
  const near = [-2, 0, 2].flatMap((d) => [-2, 0, 2].map((turn) => [x + d * Math.cos(rad(h)), y + d * Math.sin(rad(h)), h + turn] as const));
  if (near.every(scores)) return [x, y, h];
  const [ox, oy] = raisedOpening('red', up);
  const away = Math.atan2(y - oy, x - ox);
  const heading = (((away * 180) / Math.PI + 180) % 360 + 360) % 360;
  const blocks = obstacles(v.height).map(boxCorners);
  // The longest unbroken stretch leaves the most room for a robot that stops a little off.
  let stretch: [number, number, number][] = [];
  let best = stretch;
  for (let d = 22; d <= 75; d += 1) {
    const spot: [number, number, number] = [ox + d * Math.cos(away), oy + d * Math.sin(away), heading];
    const shape = corners({ x: spot[0], y: spot[1], headingDegrees: heading }, v);
    const fits = shape.every((c) => Math.max(Math.abs(c[0]), Math.abs(c[1])) < FIELD.insideHalf - 1) && blocks.every((b) => gap(shape, b) > 1);
    if (fits && scores(spot)) stretch.push(spot);
    else stretch = [];
    if (stretch.length > best.length) best = stretch;
  }
  return best[Math.floor(best.length / 2)] ?? [x, y, h];
}

/** Leaves the wall, launches the four pollen it starts with, and parks. */
export function exampleAuto(alliance: Alliance, robot: Readonly<RobotValues> = placeholderProfile().values): Pick<AutoPlan, 'name' | 'points'> {
  return {
    name: 'Tip and park',
    points: [
      point(-(FIELD.insideHalf - robot.length / 2), 0, 0),
      point(...launchSpot([-13, -52, 90], HIVE_START.red, robot), { before: [-18, -4], after: [-14, -2], actions: [{ kind: 'launch', count: 4 }] }),
      point(-56, 33, 90, { before: [4, -34] }),
    ].map((p) => turned(p, alliance)),
  };
}

/** Inches to aim past the front of a flower. With less, a robot that was set down slightly wrong stops short of the pollen. */
const PRESS = 2.2;

/**
 * Launches the pollen it starts with, picks up four from each flower on its own
 * side, and launches those too. Three pollen tip the hive the first time, and
 * eight tip it again (M 10.3.1 and GUIDE 11).
 */
export function intakeAndShootAuto(alliance: Alliance, robot: Readonly<RobotValues> = placeholderProfile().values): Pick<AutoPlan, 'name' | 'points'> {
  // The first ball goes in right away, and the others drop down one at a time.
  const seconds = Math.round((0.9 + 3 * robot.intakeTime) * 10) / 10;
  const fetch: Action[] = [{ kind: 'intake', on: true }, { kind: 'wait', seconds }, { kind: 'intake', on: false }];
  const launch: Action[] = [{ kind: 'launch', count: 4 }];
  // Aims a little too far, so the robot presses against the flower even when it was set down slightly wrong.
  const at = (turns: number): readonly [number, number, number] => {
    const [x, y] = flowerCenter(turns);
    const back = (robot.intakeSide < 2 ? robot.length : robot.width) / 2 + FLOWER.frontEdge - PRESS;
    const inward = (turns * Math.PI) / 2;
    return [x + back * Math.cos(inward), y + back * Math.sin(inward), (540 + turns * 90 - INTAKE_ANGLE[robot.intakeSide]!) % 360];
  };
  const [side1, side2] = FLOWERS.map(({ turns }) => at(turns)).filter(([x]) => x < 0).sort((a, b) => a[1] - b[1]);
  const spot2 = launchSpot([-39, 57, 303], HIVE_START.red === 'audience' ? 'scoring' : 'audience', robot);
  return {
    name: 'Intake and shoot',
    points: [
      point(-(FIELD.insideHalf - robot.length / 2), 0, 0),
      point(...launchSpot([-39, -57, 57], HIVE_START.red, robot), { before: [-2, 22], actions: launch }),
      point(...side1!, { before: [12, 0], after: [14, 6], actions: fetch }),
      point(...spot2, { before: [-1, -26], after: [6, -16], actions: launch }),
      point(...side2!, { before: [0, -16], after: [0, -16], actions: fetch }),
      point(...spot2, { before: [6, -16], actions: launch }),
      point(-56, 34, 270),
    ].map((p) => turned(p, alliance)),
  };
}

/** Ready-made autos to start from. */
export const EXAMPLE_AUTOS = [exampleAuto, intakeAndShootAuto] as const;

/** A fresh plan with only a start. */
export function emptyAuto(alliance: Alliance, length: number = ROBOT.startSize[0]): PathPoint[] {
  return [turned(point(-(FIELD.insideHalf - length / 2), 0, 0), alliance)];
}

/** Problems a team should know about before running a plan. */
export function planWarnings({ alliance, points, test }: AutoPlan, timeline: Timeline, values: Readonly<RobotValues>): string[] {
  const list: string[] = [];
  const size = { length: values.length, width: values.width };
  const start = points[0]!;
  const shape = corners(start, size);
  const s = side(alliance);
  if (!test && !touchesWall(start, size)) list.push('The robot has to touch the wall at the start (G304).');
  if (shape.some(([x]) => s * x < 0)) list.push("The robot has to start on your alliance's side (G304).");
  if (gap(shape, boxCorners(loadingZone(alliance))) < 0) list.push('The robot may not start in the loading zone (G304).');
  if (FLOWERS.some(({ turns }) => { const [x, y] = flowerCenter(turns); const r = FLOWER.halfWidth; return gap(shape, boxCorners({ x0: x - r, x1: x + r, y0: y - r, y1: y + r })) < -0.2; })) list.push('The robot may not start in a flower (G304).');

  // Pressing against a flower is fine, and the only way to get pollen out of one. Turning away from it adds a little.
  const blocks = obstacles(values.height).map((box, i) => ({ box: boxCorners(box), allowed: i < 2 ? 0.3 : PRESS + 1.3 }));
  let outside = -1;
  let hit = -1;
  let across = -1;
  for (const { kind, start: from, end, point } of timeline.blocks) {
    if (kind !== 'drive') continue;
    for (let t = from; t <= end; t += 0.05) {
      const robot = corners(timeline.poseAt(t), size);
      if (outside < 0 && robot.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > FIELD.insideHalf + 0.3)) outside = point;
      if (hit < 0 && blocks.some(({ box, allowed }) => gap(robot, box) < -allowed)) hit = point;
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
  if (!values.placer && points.some(({ actions }) => actions.some((a) => a.kind === 'place'))) list.push('This places balls in a flower, but the robot has no flower placer.');
  if (!intake && launched > ROBOT.maxBallsHeld) list.push(`This launches ${launched} balls, but the robot starts with ${ROBOT.maxBallsHeld} and the intake is never on.`);
  return list;
}
