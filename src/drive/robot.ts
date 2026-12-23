import type { Ball } from '../physics/balls';
import type { Chassis } from '../physics/chassis';
import type { DriveWorld } from '../physics/world';
import { Mechanisms, seededRandom, type MechanismInput, type PlaceKind } from '../robot/mechanisms';
import type { RobotValues } from '../robot/profile';
import type { Game } from '../season';
import type { Alliance, RobotPose } from '../season/types';
import { turnBetween } from './angles';
import { calibrate, type Calibration } from './calibrate';
import type { DriveCommand, Wheels } from './mecanum';

/** What a robot is told to do during one physics step. */
export interface Orders extends DriveCommand, MechanismInput {
  place?: PlaceKind | undefined;
  /** Exact wheel powers, for code that works them out itself. They replace the drive command. */
  powers?: Wheels;
}
export const STAND_STILL: Orders = { forward: 0, strafe: 0, turn: 0, intake: false, launch: false };

export interface RobotSetup {
  alliance: Alliance;
  station: 1 | 2;
  values: Readonly<RobotValues>;
  start: RobotPose;
  /** Saves working it out again when several robots share the same numbers. */
  calibration?: Calibration;
}

/** One robot on the field: its body, its mechanisms and the balls it carries. */
export class SimRobot {
  alliance: Alliance;
  station: 1 | 2;
  calibration: Calibration;
  readonly chassis: Chassis;
  readonly mechanisms: Mechanisms;
  /** Where it was one step earlier, for drawing between steps. */
  before: RobotPose;
  /** Orders from the last step. */
  orders: Orders = STAND_STILL;
  values: Readonly<RobotValues>;

  constructor(private readonly world: DriveWorld, readonly game: Game, setup: RobotSetup, seed: number, existing?: Chassis) {
    this.alliance = setup.alliance;
    this.station = setup.station;
    this.values = setup.values;
    this.calibration = setup.calibration ?? calibrate(setup.values);
    this.chassis = existing ?? world.addRobot(this.calibration.constants, setup.values, setup.start);
    // The same seed gives the same shots for the same driving.
    this.mechanisms = new Mechanisms(world.balls, game.rulesFor(() => this.alliance), setup.values, seededRandom(seed));
    this.before = setup.start;
  }

  get name(): string {
    return `${this.alliance === 'red' ? 'Red' : 'Blue'} ${this.station}`;
  }
  get held(): readonly Ball[] {
    return this.mechanisms.held;
  }
  get height(): number {
    return this.values.height;
  }
  get pose(): RobotPose {
    return this.chassis.pose;
  }

  start(pose: RobotPose, balls: readonly Ball[], charge = 1): void {
    this.chassis.rechargeBattery(charge);
    this.chassis.setPose(pose);
    this.before = pose;
    this.orders = STAND_STILL;
    this.mechanisms.load(balls);
  }

  setValues(values: Readonly<RobotValues>): void {
    this.values = values;
    this.calibration = calibrate(values);
    this.chassis.setConstants(this.calibration.constants);
    this.chassis.setBody(values);
    this.mechanisms.setValues(values);
  }

  /** Works the mechanisms and turns the wheels. Call before the physics takes a step. */
  act(orders: Orders, seconds: number): void {
    this.orders = orders;
    this.before = this.chassis.pose;
    this.mechanisms.step(seconds, orders, this.before, this.chassis.velocity);
    if (orders.place) this.mechanisms.place(orders.place, this.before);
  }

  /** `share` is how far the screen is between the last two steps. */
  shownPose(share: number): RobotPose {
    const { before } = this;
    const now = this.chassis.pose;
    const mix = (a: number, b: number) => a + (b - a) * share;
    return {
      x: mix(before.x, now.x),
      y: mix(before.y, now.y),
      headingDegrees: before.headingDegrees + turnBetween(before.headingDegrees, now.headingDegrees) * share,
    };
  }

  remove(): void {
    this.mechanisms.load([]);
    this.world.removeRobot(this.chassis);
  }
}
