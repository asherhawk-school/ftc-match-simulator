import RAPIER from '@dimforge/rapier3d-compat';
import { wheelPowers, type DriveCommand, type Wheels } from '../drive/mecanum';
import { AT_REST, FULL_BATTERY, restingVolts, stepDrive, type Battery, type DriveConstants, type DriveStep, type Motion } from '../drive/model';
import type { RobotPose } from '../season/types';
import { GROUPS, KILOGRAMS, METERS } from './units';

/** Robots faster than this get a check that they did not jump past something in one step. Inches per second. */
const FAST = 40;
/** Guess. How much a robot's sides drag along what they hit. */
export const SIDE_FRICTION = 0.25;

export interface RobotBody {
  length: number;
  width: number;
  height: number;
  /** Pounds. */
  weight: number;
}

const still = (): DriveStep => ({ motion: AT_REST, battery: FULL_BATTERY, slipping: [false, false, false, false], wheelSpeeds: [0, 0, 0, 0] });

/** One robot's body, wheels and battery. It slides on the floor and bumps into everything solid. */
export class Chassis {
  battery: Battery = FULL_BATTERY;
  last: DriveStep = still();
  powers: Wheels = [0, 0, 0, 0];
  /** How much hitting something changed the speed in the last step, in inches per second. */
  impact = 0;
  size = { length: 0, width: 0 };
  readonly body: RAPIER.RigidBody;
  private collider: RAPIER.Collider | null = null;
  private wanted = { x: 0, y: 0 };

  constructor(private readonly world: RAPIER.World, private constants: DriveConstants, body: RobotBody, start: RobotPose) {
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .enabledTranslations(true, true, false)
        .enabledRotations(false, false, true)
        .setCanSleep(false),
    );
    this.setBody(body);
    this.setPose(start);
  }

  get pose(): RobotPose {
    const { x, y } = this.body.translation();
    return { x: x / METERS, y: y / METERS, headingDegrees: (this.heading * 180) / Math.PI };
  }

  /** Radians, counterclockwise from +x. */
  get heading(): number {
    const { z, w } = this.body.rotation();
    return 2 * Math.atan2(z, w);
  }

  /** Where the robot is and how much floor it covers. */
  get footprint(): { pose: RobotPose; size: { length: number; width: number } } {
    return { pose: this.pose, size: this.size };
  }

  /** Speed across the field, in inches per second. */
  get velocity(): readonly [number, number] {
    const v = this.body.linvel();
    return [v.x / METERS, v.y / METERS];
  }

  /** Speeds as the robot sees them, in inches and radians per second. */
  get motion(): Motion {
    const v = this.body.linvel();
    const cos = Math.cos(this.heading);
    const sin = Math.sin(this.heading);
    return {
      forward: (v.x * cos + v.y * sin) / METERS,
      strafe: (v.x * sin - v.y * cos) / METERS,
      turn: -this.body.angvel().z,
    };
  }

  setConstants(constants: DriveConstants): void {
    this.constants = constants;
  }

  setBody({ length, width, height, weight }: RobotBody): void {
    if (this.collider) this.world.removeCollider(this.collider, false);
    this.size = { length, width };
    const mass = weight * KILOGRAMS;
    const [l, w, h] = [length * METERS, width * METERS, height * METERS];
    const lift = 0.1 * METERS;
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(l / 2, w / 2, (h - lift) / 2)
        .setTranslation(0, 0, (h + lift) / 2)
        .setFriction(SIDE_FRICTION)
        .setRestitution(0.1)
        .setCollisionGroups(GROUPS.robot)
        .setMassProperties(mass, { x: 0, y: 0, z: 0 }, {
          x: (mass * (w * w + h * h)) / 12, y: (mass * (l * l + h * h)) / 12, z: (mass * (l * l + w * w)) / 12,
        }, { x: 0, y: 0, z: 0, w: 1 }),
      this.body,
    );
  }

  /** Puts the robot down at rest. */
  setPose({ x, y, headingDegrees }: RobotPose): void {
    const half = (headingDegrees * Math.PI) / 360;
    this.body.setTranslation({ x: x * METERS, y: y * METERS, z: 0 }, true);
    this.body.setRotation({ x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.last = { ...still(), battery: this.battery };
    this.powers = [0, 0, 0, 0];
    this.impact = 0;
  }

  /** `charge` is 1 for a full battery. */
  rechargeBattery(charge = 1): void {
    this.battery = { charge, volts: restingVolts(charge) };
  }

  /** Works out the speed the wheels give it. Call right before the physics takes a step. */
  drive(command: DriveCommand, seconds: number): void {
    this.drivePowers(wheelPowers(command), seconds);
  }

  drivePowers(powers: Wheels, seconds: number): void {
    this.powers = powers;
    this.last = stepDrive(this.constants, this.motion, this.battery, powers, seconds);
    this.battery = this.last.battery;
    const { forward, strafe, turn } = this.last.motion;
    const cos = Math.cos(this.heading);
    const sin = Math.sin(this.heading);
    this.wanted = { x: (forward * cos + strafe * sin) * METERS, y: (forward * sin - strafe * cos) * METERS };
    this.body.setLinvel({ ...this.wanted, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: -turn }, true);
    this.body.enableCcd(Math.hypot(forward, strafe) > FAST);
  }

  /** Call right after the physics took a step. */
  afterStep(): void {
    const v = this.body.linvel();
    this.impact = Math.hypot(v.x - this.wanted.x, v.y - this.wanted.y) / METERS;
  }

  remove(): void {
    this.world.removeRigidBody(this.body);
  }
}
