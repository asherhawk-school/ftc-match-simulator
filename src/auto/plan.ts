import type { Limits } from './follower';
import { startPower } from '../drive/model';
import type { Calibration } from '../drive/calibrate';
import type { RobotValues } from '../robot/profile';
import type { Alliance, RobotPose, Vec2 } from '../season/types';
import { Drive } from './follower';

export type Action =
  | { kind: 'intake'; on: boolean }
  | { kind: 'launch'; count: number }
  | { kind: 'place'; ball: 'pollen' | 'nectar'; count: number }
  | { kind: 'wait'; seconds: number };

/** A place the robot drives through, or stops at when it has something to do there. */
export interface PathPoint {
  x: number;
  y: number;
  headingDegrees: number;
  /** Bends the path before and after this point. Offsets in inches, or null for a straight line to the next point. */
  before: Vec2 | null;
  after: Vec2 | null;
  /** Percent of full power on the way to this point. */
  power: number;
  actions: Action[];
}

/** A whole autonomous. The first point is where the robot starts. */
export interface AutoPlan {
  id: string;
  name: string;
  alliance: Alliance;
  points: PathPoint[];
  /** A short path for checking a real robot, which does not have to follow the rules for starting a match. */
  test?: true;
}

export const stops = (action: Action): boolean => action.kind !== 'intake';

/** Ten-thousandths of an inch are plenty, and they keep the exported Java easy to read. */
const tidy = (v: number) => Math.round(v * 1e4) / 1e4;

/** The control points between two points, or null for a straight line. A missing handle lies a third of the way along. */
export function handles(from: PathPoint, to: PathPoint): [Vec2, Vec2] | null {
  if (!from.after && !to.before) return null;
  const third = (a: number, b: number) => tidy(a + (b - a) / 3);
  return [
    from.after ? [tidy(from.x + from.after[0]), tidy(from.y + from.after[1])] : [third(from.x, to.x), third(from.y, to.y)],
    to.before ? [tidy(to.x + to.before[0]), tidy(to.y + to.before[1])] : [third(to.x, from.x), third(to.y, from.y)],
  ];
}

/** The most power any wheel may get: what the plan uses, and some more to fix errors with. */
export const mostPower = (plan: AutoPlan): number => Math.min(1, Math.max(0, ...plan.points.slice(1).map((p) => p.power)) / 100 + 0.2);

export type Step =
  /** `marks` are things to do while driving, once the plan is this many seconds in. */
  | { kind: 'drive'; drive: Drive; from: number; to: number; marks: { at: number; action: Action }[] }
  | { kind: 'act'; action: Action; point: number };

/** Turns a plan into things to do one after the other. The robot only stops where it has to. */
export function toSteps(plan: AutoPlan, limits: Limits): Step[] {
  const { points } = plan;
  const first = points[0]!;
  const steps: Step[] = first.actions.map((action) => ({ kind: 'act', action, point: 0 }));
  let from = 0;
  while (from < points.length - 1) {
    const start = points[from]!;
    const drive = new Drive(start.x, start.y, start.headingDegrees);
    let to = from;
    do {
      const a = points[to]!;
      const b = points[++to]!;
      const bend = handles(a, b);
      if (bend) drive.curveTo(...bend[0], ...bend[1], b.x, b.y, b.headingDegrees, b.power / 100);
      else drive.lineTo(b.x, b.y, b.headingDegrees, b.power / 100);
    } while (to < points.length - 1 && !points[to]!.actions.some(stops));
    drive.plan(limits);
    const marks = [];
    for (let i = from + 1; i < to; i++) for (const action of points[i]!.actions) marks.push({ at: drive.timeAtEndOf(i - from - 1), action });
    steps.push({ kind: 'drive', drive, from, to, marks });
    for (const action of points[to]!.actions) steps.push({ kind: 'act', action, point: to });
    from = to;
  }
  return steps;
}

/** What the path follower may ask of this robot. */
export function limitsOf(values: Readonly<RobotValues>, { constants }: Calibration): Limits {
  const start = startPower(constants);
  const response = values.timeToFull / 3; // 95% of full speed takes three of these.
  return {
    topSpeed: values.topSpeed,
    strafeSpeed: values.strafeSpeed,
    turnSpeed: (values.turnSpeed * Math.PI) / 180,
    response,
    // Some room to spare, so a plan does not need everything the robot has.
    speedUp: 0.6 * Math.min(values.topSpeed / response, constants.gripAccel),
    slowDown: 0.6 * Math.min(values.topSpeed ** 2 / (2 * values.stopDistance) + values.topSpeed / response / 2, constants.gripAccel),
    startForward: start.forward,
    startStrafe: start.strafe,
    startTurn: start.turn,
  };
}

/** How long an action may take before the robot goes on without it. */
export function patience(action: Action, values: Readonly<Pick<RobotValues, 'launchTime' | 'placeTime'>>): number {
  if (action.kind === 'wait') return action.seconds;
  if (action.kind === 'launch') return 1 + action.count * values.launchTime * 1.5;
  if (action.kind === 'place') return 1 + action.count * values.placeTime * 1.5;
  return 0;
}

/** How long an action should take. */
export function usualTime(action: Action, values: Readonly<Pick<RobotValues, 'launchTime' | 'placeTime'>>): number {
  if (action.kind === 'wait') return action.seconds;
  if (action.kind === 'launch') return Math.max(0, action.count - 1) * values.launchTime;
  if (action.kind === 'place') return Math.max(0, action.count - 1) * values.placeTime;
  return 0;
}

export interface Block {
  kind: 'drive' | Action['kind'];
  label: string;
  start: number;
  end: number;
  /** The point it goes to or happens at. */
  point: number;
}

/** What happens when, if everything goes as planned. */
export class Timeline {
  readonly blocks: readonly Block[];
  readonly length: number;
  private readonly drives: { start: number; end: number; drive: Drive }[] = [];

  constructor(readonly plan: AutoPlan, readonly steps: readonly Step[], values: Readonly<RobotValues>) {
    const blocks: Block[] = [];
    let time = 0;
    for (const step of steps) {
      const start = time;
      if (step.kind === 'drive') {
        time += step.drive.duration;
        this.drives.push({ start, end: time, drive: step.drive });
        blocks.push({ kind: 'drive', label: `Drive to point ${step.to}`, start, end: time, point: step.to });
        for (const { at, action } of step.marks) blocks.push({ kind: action.kind, label: describe(action), start: start + at, end: start + at, point: step.from });
      } else {
        time += usualTime(step.action, values);
        blocks.push({ kind: step.action.kind, label: describe(step.action), start, end: time, point: step.point });
      }
    }
    this.blocks = blocks;
    this.length = time;
  }

  /** Where the plan has the robot at a time. */
  poseAt(time: number): RobotPose {
    const { x, y, headingDegrees } = this.plan.points[0]!;
    let pose: RobotPose = { x, y, headingDegrees };
    for (const { start, end, drive } of this.drives) {
      if (time < start) break;
      pose = poseOn(drive, Math.min(time, end) - start);
    }
    return pose;
  }
}

/** Where a drive has the robot, some seconds after it starts. */
export function poseOn(drive: Drive, time: number): RobotPose {
  const last = drive.x.length - 1;
  let i = 0;
  while (i < last - 1 && drive.time[i + 1]! <= time) i++;
  const span = drive.time[i + 1]! - drive.time[i]!;
  const v0 = drive.speed[i]!;
  const v1 = drive.speed[i + 1]!;
  const t = Math.min(span, Math.max(0, time - drive.time[i]!));
  const share = span > 0 ? (v0 * t + ((v1 - v0) * t * t) / (2 * span)) / (((v0 + v1) / 2) * span) : 1;
  const mix = (list: readonly number[]) => list[i]! + (list[i + 1]! - list[i]!) * share;
  return { x: mix(drive.x), y: mix(drive.y), headingDegrees: (mix(drive.heading) * 180) / Math.PI };
}

export function describe(action: Action): string {
  switch (action.kind) {
    case 'intake': return action.on ? 'Intake on' : 'Intake off';
    case 'launch': return `Launch ${action.count}`;
    case 'place': return `Place ${action.count} ${action.ball}`;
    case 'wait': return `Wait ${action.seconds} s`;
  }
}
