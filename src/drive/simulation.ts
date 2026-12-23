import type { Object3D } from 'three';
import type { Ball } from '../physics/balls';
import { DriveWorld } from '../physics/world';
import { Mechanisms, seededRandom, type PlaceKind } from '../robot/mechanisms';
import type { RobotProfile } from '../robot/profile';
import { startPose } from '../robot/start';
import { Game } from '../season';
import type { Alliance, RobotPose, Season, Vec3 } from '../season/types';
import { turnBetween } from './angles';
import { calibrate, type Calibration } from './calibrate';
import type { DriverInput } from './controls';
import { fieldToRobot, type DriveCommand } from './mecanum';
import { STEP } from './model';

/** After a pause, such as a hidden tab, time does not try to catch up by more than this. */
const LONGEST_FRAME = 0.1;

/** The robot, the balls, the game and the clock. Knows nothing about the screen. */
export class Simulation {
  alliance: Alliance = 'red';
  fieldRelative = false;
  calibration: Calibration;
  readonly world: DriveWorld;
  readonly game: Game;
  readonly mechanisms: Mechanisms;
  private leftover = 0;
  private before: RobotPose;

  constructor(private readonly season: Season, field: Object3D, private profile: RobotProfile) {
    this.calibration = calibrate(profile.values);
    this.before = startPose(season, this.alliance, profile.values.length);
    this.world = new DriveWorld(season, field, this.calibration.constants, profile.values, this.before);
    this.game = new Game(this.world, profile.values);
    // The same seed every time, so the same driving gives the same shots.
    this.mechanisms = new Mechanisms(this.world.balls, this.game.rulesFor(() => this.alliance), profile.values, seededRandom(1));
    this.reset();
  }

  /** Every ball and the robot back to the start, with a full battery. */
  reset(): void {
    this.before = startPose(this.season, this.alliance, this.profile.values.length);
    this.world.setPose(this.before);
    this.world.rechargeBattery();
    this.mechanisms.load(this.game.reset(this.alliance));
    this.leftover = 0;
  }

  setAlliance(alliance: Alliance): void {
    this.alliance = alliance;
    this.reset();
  }

  setProfile(profile: RobotProfile): void {
    const old = this.profile.values;
    const now = profile.values;
    this.profile = profile;
    this.calibration = calibrate(now);
    this.world.setConstants(this.calibration.constants);
    this.world.setBody(now);
    this.world.balls.setSettings(now);
    this.game.setSettings(now);
    this.mechanisms.setValues(now);
    // A bigger robot might not fit where the old one stood.
    if (old.length !== now.length || old.width !== now.width || old.height !== now.height) this.reset();
  }

  /** What the wheels are asked to do for this input, with slow mode and field-relative driving applied. */
  command(input: DriverInput): DriveCommand {
    const scale = input.slow ? this.profile.values.slowSpeed / 100 : 1;
    const command = { forward: input.forward * scale, strafe: input.strafe * scale, turn: input.turn * scale };
    // Drivers stand behind their own wall and look across the field.
    return this.fieldRelative ? fieldToRobot(command, this.world.heading, this.alliance === 'red' ? 0 : Math.PI) : command;
  }

  /** Runs the clock forward. Physics always uses the same step, whatever the screen's speed. */
  advance(seconds: number, input: DriverInput): void {
    this.leftover += Math.min(seconds, LONGEST_FRAME);
    while (this.leftover >= STEP) {
      this.before = this.world.pose;
      this.mechanisms.step(STEP, input, this.before, this.world.velocity);
      this.world.step(this.command(input));
      this.game.step(STEP);
      this.leftover -= STEP;
    }
  }

  /** Returns why it could not, or null. */
  place(kind: PlaceKind): string | null {
    return this.mechanisms.place(kind, this.world.pose);
  }

  /** Returns why it could not, or null. */
  enterNectar(): string | null {
    return this.game.enterNectar(this.alliance, this.robots);
  }

  get robots() {
    return [{ alliance: this.alliance, ...this.world.footprint }];
  }

  /** Where to draw a ball. */
  shownBall(ball: Ball, robot: RobotPose): Vec3 {
    if (ball.state === 'held') return this.mechanisms.heldPosition(ball, robot);
    const share = this.leftover / STEP;
    const { before, position } = ball;
    return [0, 1, 2].map((i) => before[i]! + (position[i]! - before[i]!) * share) as unknown as Vec3;
  }

  /** Where to draw the robot: between the last two steps, so it looks smooth on any screen. */
  get shownPose(): RobotPose {
    const share = this.leftover / STEP;
    const now = this.world.pose;
    const mix = (a: number, b: number) => a + (b - a) * share;
    return {
      x: mix(this.before.x, now.x),
      y: mix(this.before.y, now.y),
      headingDegrees: this.before.headingDegrees + turnBetween(this.before.headingDegrees, now.headingDegrees) * share,
    };
  }
}
