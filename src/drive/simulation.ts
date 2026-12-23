import type { Object3D } from 'three';
import { DriveWorld } from '../physics/world';
import type { RobotProfile } from '../robot/profile';
import { startPose } from '../robot/start';
import type { Alliance, RobotPose, Season } from '../season/types';
import { turnBetween } from './angles';
import { calibrate, type Calibration } from './calibrate';
import type { DriverInput } from './controls';
import { fieldToRobot, type DriveCommand } from './mecanum';
import { STEP } from './model';

/** After a pause, such as a hidden tab, time does not try to catch up by more than this. */
const LONGEST_FRAME = 0.1;

/** The robot, its settings and the clock. Knows nothing about the screen. */
export class Simulation {
  alliance: Alliance = 'red';
  fieldRelative = false;
  calibration: Calibration;
  readonly world: DriveWorld;
  private leftover = 0;
  private before: RobotPose;

  constructor(private readonly season: Season, field: Object3D, private profile: RobotProfile) {
    this.calibration = calibrate(profile.values);
    this.before = startPose(season, this.alliance, profile.values.length);
    this.world = new DriveWorld(season, field, this.calibration.constants, profile.values, this.before);
  }

  /** Back to the start with a full battery. */
  reset(): void {
    this.before = startPose(this.season, this.alliance, this.profile.values.length);
    this.world.setPose(this.before);
    this.world.rechargeBattery();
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
      this.world.step(this.command(input));
      this.leftover -= STEP;
    }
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
