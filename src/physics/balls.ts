import RAPIER from '@dimforge/rapier3d-compat';
import type { BallKind, Season, Vec3 } from '../season/types';
import { GROUPS, KILOGRAMS_PER_OUNCE, METERS } from './units';

export interface BallSettings {
  /** Ounces. */
  pollenWeight: number;
  nectarWeight: number;
  /** How high a ball comes back after a 36 in drop, in inches. */
  bounceHeight: number;
}

const DROP_HEIGHT = 36;
/** GUESS. Smooth plastic on smooth plastic. Rapier averages the two sides of a contact. */
export const PLASTIC_FRICTION = 0.2;
/** GUESS. How quickly a rolling ball slows down on foam tiles, per second. */
const ROLLING_DRAG = 1.6;
/** GUESS. A smooth ball is about 0.5. */
const DRAG_COEFFICIENT = 0.5;
const AIR_DENSITY = 1.2; // kg per cubic meter
/** Slower than this, air does not matter. Meters per second. */
const DRAG_FROM = 1;
/** Faster than this, a ball could jump through a thin panel in one step without an extra check. Meters per second. */
const FAST = 2;
/** Seconds after a release during which a ball ignores the robot it came from. */
const LEAVING = 0.3;

export type BallState =
  /** Moving or resting on the field, or on the floor around it. */
  | 'free'
  /** Carried by a robot. */
  | 'held'
  /** Waiting with the drive team. */
  | 'waiting';

export interface Ball {
  readonly id: string;
  readonly kind: BallKind;
  /** Inches. */
  readonly radius: number;
  /** Where it starts the match, in field space. */
  readonly start: Vec3;
  /** Center, in inches. */
  position: Vec3;
  /** Where it was one step earlier, for drawing between steps. */
  before: Vec3;
  state: BallState;
  /** False while it moves. */
  resting: boolean;
}

interface Physical extends Ball {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  leaving: number;
}

/** How much a ball slows down in the air, per inch it travels. */
export function airDrag(radius: number, ounces: number): number {
  const area = Math.PI * (radius * METERS) ** 2;
  return ((AIR_DENSITY * DRAG_COEFFICIENT * area) / (2 * ounces * KILOGRAMS_PER_OUNCE)) * METERS;
}

/** Every ball in the match. */
export class Balls {
  readonly all: readonly Ball[];
  private readonly physical: readonly Physical[];
  private settings: BallSettings;

  constructor(world: RAPIER.World, season: Season, settings: BallSettings, startOf: (element: string, position: Vec3) => Vec3) {
    this.settings = settings;
    this.physical = season.elements.flatMap((element) => element.parts.flatMap((part): Physical[] => {
      if (!part.scoring || part.shape.kind !== 'ball') return [];
      const { radius } = part.shape;
      const start = startOf(element.id, part.position ?? [0, 0, 0]);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setAngularDamping(ROLLING_DRAG));
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(radius * METERS)
          .setFriction(PLASTIC_FRICTION)
          // One bounce number for everything a ball hits, since only one can be measured.
          .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max)
          .setCollisionGroups(GROUPS.ball),
        body,
      );
      return [{ id: `${element.id}/${part.id}`, kind: part.scoring, radius, start, position: start, before: start, state: 'free', resting: false, body, collider, leaving: 0 }];
    }));
    this.all = this.physical;
    this.setSettings(settings);
    for (const ball of this.physical) this.put(ball, ball.start);
  }

  setSettings(settings: BallSettings): void {
    this.settings = settings;
    const bounce = Math.sqrt(settings.bounceHeight / DROP_HEIGHT);
    for (const { kind, collider } of this.physical) {
      collider.setMass(this.ounces(kind) * KILOGRAMS_PER_OUNCE);
      collider.setRestitution(bounce);
    }
  }

  ounces(kind: BallKind): number {
    return kind === 'pollen' ? this.settings.pollenWeight : this.settings.nectarWeight;
  }

  /** Puts a ball on the field, moving at `velocity` inches per second. */
  put(ball: Ball, position: Vec3, velocity: Vec3 = [0, 0, 0], fromRobot = false): void {
    const b = this.find(ball);
    b.state = 'free';
    b.position = b.before = position;
    b.resting = false;
    b.leaving = fromRobot ? LEAVING : 0;
    b.collider.setCollisionGroups(fromRobot ? GROUPS.leavingBall : GROUPS.ball);
    b.body.setEnabled(true);
    b.body.setTranslation(meters(position), true);
    b.body.setLinvel(meters(velocity), true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Takes a ball off the field. Whoever has it sets its position from now on. */
  take(ball: Ball, state: 'held' | 'waiting', position: Vec3 = ball.position): void {
    const b = this.find(ball);
    b.state = state;
    b.position = b.before = position;
    b.resting = true;
    b.body.setEnabled(false);
  }

  /** The lowest height at or above `z` where a ball of this size clears every other one. */
  clearHeight([x, y, z]: Vec3, radius: number): number {
    const near = this.physical.filter((b) => b.state === 'free' && Math.hypot(b.position[0] - x, b.position[1] - y) < b.radius + radius);
    return near.reduce((low, b) => (Math.abs(b.position[2] - low) < b.radius + radius ? b.position[2] + b.radius + radius : low), z);
  }

  /** Whether a ball of this size fits here without touching another. */
  isClear([x, y, z]: Vec3, radius: number): boolean {
    return this.physical.every((b) => b.state !== 'free' || Math.hypot(b.position[0] - x, b.position[1] - y, b.position[2] - z) >= b.radius + radius);
  }

  /** Call right before the physics takes a step. */
  beforeStep(seconds: number): void {
    for (const b of this.physical) {
      if (b.state !== 'free') continue;
      if (b.leaving > 0) {
        b.leaving -= seconds;
        if (b.leaving <= 0) b.collider.setCollisionGroups(GROUPS.ball);
      }
      if (b.body.isSleeping()) continue;
      const v = b.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      b.body.enableCcd(speed > FAST);
      if (speed < DRAG_FROM) continue;
      const keep = 1 - (airDrag(b.radius, this.ounces(b.kind)) / METERS) * speed * seconds;
      b.body.setLinvel({ x: v.x * keep, y: v.y * keep, z: v.z * keep }, false);
    }
  }

  /** Call right after the physics took a step. */
  afterStep(): void {
    for (const b of this.physical) {
      if (b.state !== 'free') continue;
      const asleep = b.body.isSleeping();
      if (asleep && b.resting) continue;
      const { x, y, z } = b.body.translation();
      b.before = b.position;
      b.position = [x / METERS, y / METERS, z / METERS];
      b.resting = asleep;
    }
  }

  private find(ball: Ball): Physical {
    return ball as Physical; // Every Ball handed out is one of `physical`.
  }
}

const meters = ([x, y, z]: Vec3) => ({ x: x * METERS, y: y * METERS, z: z * METERS });
