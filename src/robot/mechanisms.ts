import { airDrag, type Ball, type Balls } from '../physics/balls';
import type { RobotPose, Vec3 } from '../season/types';
import { flightPath } from './flight';
import type { RobotValues } from './profile';

/** What the season says about its field. */
export interface MechanismRules {
  /** Whether a robot is allowed to pick this ball up from where it is. */
  canPickUp(ball: Ball): boolean;
  /** The middle of the opening nearest to this point, at the height of its top, if one is within `reach`. */
  openingNear(point: Vec3, reach: number): Vec3 | null;
  /** What a turret points at. */
  aimAt(): Vec3;
  /** Whether a launched ball that follows this path scores. */
  isOnTarget(path: readonly Vec3[], radius: number): boolean;
}

export interface MechanismInput {
  intake: boolean;
  launch: boolean;
}
export type PlaceKind = 'pollen' | 'nectar';

/** Unit steps toward each side of the robot: front, back, left, right. */
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/** A ball higher than this above the floor is resting on something. Inches. */
const OFF_THE_FLOOR = 1;
/** GUESS. How far off center a ball drops into a flower, in inches. Also keeps balls from stacking perfectly straight. */
const PLACE_SCATTER = 0.08;
/** Seconds a ball takes to move into the robot. Only for looks. */
const SWALLOW = 0.15;

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** The robot's intake, launcher and flower placer, and the balls it carries. */
export class Mechanisms {
  /** In the order they were picked up. */
  readonly held: Ball[] = [];
  private readonly entry = new Map<Ball, { from: Vec3; age: number }>();
  private intakeWait = 0;
  private launchWait = 0;
  private placeWait = 0;

  constructor(private readonly balls: Balls, private readonly rules: MechanismRules, private values: Readonly<RobotValues>, private random: () => number) {}

  setValues(values: Readonly<RobotValues>): void {
    this.values = values;
  }

  /** Starts the random numbers over, so a run can be repeated. */
  reseed(seed: number): void {
    this.random = seededRandom(seed);
  }

  /** Empties the robot and loads these balls. */
  load(balls: readonly Ball[]): void {
    this.held.length = 0;
    this.entry.clear();
    this.intakeWait = this.launchWait = this.placeWait = 0;
    for (const ball of balls) {
      this.balls.take(ball, 'held');
      this.held.push(ball);
    }
  }

  /** `velocity` is the robot's own, across the field in inches per second. */
  step(seconds: number, input: MechanismInput, pose: RobotPose, velocity: readonly [number, number]): void {
    this.intakeWait -= seconds;
    this.launchWait -= seconds;
    this.placeWait -= seconds;
    for (const e of this.entry.values()) e.age += seconds;
    if (input.intake && this.intakeWait <= 0 && this.held.length < this.values.capacity) this.pickUp(pose);
    if (input.launch && this.launchWait <= 0) this.launch(pose, velocity);
  }

  /** Drops one ball into the flower the robot is lined up with. Returns why it could not, or null. */
  place(kind: PlaceKind, pose: RobotPose): string | null {
    if (!this.values.placer) return 'This robot has no flower placer.';
    const target = this.placeTarget(pose);
    const i = this.held.findIndex((b) => (b.kind === 'pollen') === (kind === 'pollen'));
    if (i < 0) return `No ${kind} on board.`;
    if (!target) return 'Not lined up with a flower.';
    if (this.placeWait > 0) return null; // Still busy with the last one.
    const ball = this.remove(i);
    const x = target[0] + PLACE_SCATTER * bell(this.random);
    const y = target[1] + PLACE_SCATTER * bell(this.random);
    const z = this.balls.clearHeight([x, y, this.values.placeHeight + ball.radius], ball.radius);
    this.balls.put(ball, [x, y, z], [0, 0, 0], true);
    this.placeWait = this.values.placeTime;
    return null;
  }

  /** The flower opening the placer is lined up with, if any. */
  placeTarget(pose: RobotPose): Vec3 | null {
    if (!this.values.placer) return null;
    const [x, y] = toField(pose, this.values.length / 2 + this.values.placeReach, 0);
    const opening = this.rules.openingNear([x, y, this.values.placeHeight], this.values.placeTolerance);
    return opening && opening[2] <= this.values.placeHeight ? opening : null;
  }

  /** Radians across the field. */
  launchHeading(pose: RobotPose): number {
    if (!this.values.turret) return rad(pose.headingDegrees);
    const [x, y] = this.rules.aimAt();
    return Math.atan2(y - pose.y, x - pose.x);
  }

  /** Where the next ball would go with no scatter, or null with nothing to launch. */
  preview(pose: RobotPose, velocity: readonly [number, number]): { path: Vec3[]; onTarget: boolean } | null {
    const next = this.held[0];
    if (!next) return null;
    const { from, speed } = this.shot(pose, velocity, this.launchHeading(pose), rad(this.values.launchAngle));
    const path = flightPath(from, speed, airDrag(next.radius, this.balls.ounces(next.kind)));
    return { path, onTarget: this.rules.isOnTarget(path, next.radius) };
  }

  /** Where to draw a carried ball. They ride on top, in rows of two behind the middle. */
  heldPosition(ball: Ball, pose: RobotPose): Vec3 {
    const i = this.held.indexOf(ball);
    const slot = toField(pose, -4 - 3.8 * Math.floor(i / 2), i % 2 ? -1.95 : 1.95, this.values.height + ball.radius);
    const entry = this.entry.get(ball);
    const share = entry ? Math.min(1, entry.age / SWALLOW) : 1;
    if (!entry || share === 1) return slot;
    return [0, 1, 2].map((k) => entry.from[k]! + (slot[k]! - entry.from[k]!) * share) as unknown as Vec3;
  }

  private pickUp(pose: RobotPose): void {
    const { intakeSide, intakeWidth, intakeReach, length, width } = this.values;
    const [sideX, sideY] = SIDES[intakeSide]!;
    const edge = (sideX ? length : width) / 2;
    const cos = Math.cos(rad(pose.headingDegrees));
    const sin = Math.sin(rad(pose.headingDegrees));
    let best: { ball: Ball; out: number } | null = null;
    for (const ball of this.balls.all) {
      if (ball.state !== 'free' || ball.position[2] > ball.radius + OFF_THE_FLOOR) continue;
      const dx = ball.position[0] - pose.x;
      const dy = ball.position[1] - pose.y;
      const forward = dx * cos + dy * sin;
      const left = dy * cos - dx * sin;
      const out = forward * sideX + left * sideY - edge;
      const across = forward * sideY + left * sideX;
      if (out < 0 || out > intakeReach || Math.abs(across) > intakeWidth / 2) continue;
      if ((!best || out < best.out) && this.rules.canPickUp(ball)) best = { ball, out };
    }
    if (!best) return;
    this.entry.set(best.ball, { from: best.ball.position, age: 0 });
    this.balls.take(best.ball, 'held');
    this.held.push(best.ball);
    this.intakeWait = this.values.intakeTime;
  }

  private launch(pose: RobotPose, velocity: readonly [number, number]): void {
    if (!this.held.length) return;
    const scatter = () => rad(this.values.launchSpread) * bell(this.random);
    const { from, speed } = this.shot(pose, velocity, this.launchHeading(pose) + scatter(), rad(this.values.launchAngle) + scatter());
    this.balls.put(this.remove(0), from, speed, true);
    this.launchWait = this.values.launchTime;
  }

  private shot(pose: RobotPose, [vx, vy]: readonly [number, number], heading: number, angle: number): { from: Vec3; speed: Vec3 } {
    const { launchSpeed, launchHeight, launchForward } = this.values;
    const flat = launchSpeed * Math.cos(angle);
    return {
      from: toField(pose, launchForward, 0, launchHeight),
      speed: [vx + flat * Math.cos(heading), vy + flat * Math.sin(heading), launchSpeed * Math.sin(angle)],
    };
  }

  private remove(index: number): Ball {
    const [ball] = this.held.splice(index, 1);
    this.entry.delete(ball!);
    return ball!;
  }
}

function toField({ x, y, headingDegrees }: RobotPose, forward: number, left: number, z = 0): Vec3 {
  const cos = Math.cos(rad(headingDegrees));
  const sin = Math.sin(rad(headingDegrees));
  return [x + forward * cos - left * sin, y + forward * sin + left * cos, z];
}

/** Random number with a bell curve around 0. About two thirds fall between -1 and 1. */
export function bell(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/** Random numbers that come out the same every time for the same seed, so runs can be repeated. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
