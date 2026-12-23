import type { Object3D } from 'three';
import type { Ball } from '../physics/balls';
import { DriveWorld } from '../physics/world';
import type { Mechanisms, PlaceKind } from '../robot/mechanisms';
import type { RobotProfile } from '../robot/profile';
import { startPose } from '../robot/start';
import { Game } from '../season';
import type { Alliance, RobotPose, Season, Vec3 } from '../season/types';
import { calibrate, type Calibration } from './calibrate';
import type { DriverInput } from './controls';
import { fieldToRobot, wheelPowers, type DriveCommand } from './mecanum';
import { STEP } from './model';
import { SimRobot, STAND_STILL, type Orders, type RobotSetup } from './robot';

/** After a pause, such as a hidden tab, time does not try to catch up by more than this. */
const LONGEST_FRAME = 0.1;

/** Everything needed to draw one moment. */
export interface Frame {
  robots: readonly { pose: RobotPose; /** Radians. */ aim: number }[];
  balls: readonly Vec3[];
  hives: Readonly<Record<Alliance, number>>;
}

/** The robots, the balls, the game and the clock. Knows nothing about the screen. */
export class Simulation {
  fieldRelative = false;
  readonly world: DriveWorld;
  readonly game: Game;
  /** The first one is yours. */
  readonly robots: SimRobot[] = [];
  private leftover = 0;

  constructor(private readonly season: Season, field: Object3D, private profile: RobotProfile) {
    const { values } = profile;
    const start = startPose(season, 'red', values.length);
    const calibration = calibrate(values);
    this.world = new DriveWorld(season, field, calibration.constants, values, start);
    this.game = new Game(this.world, values);
    this.robots.push(new SimRobot(this.world, this.game, { alliance: 'red', station: 1, values, start, calibration }, 1, this.world.robots[0]));
    this.reset();
  }

  /** Length of one step. */
  readonly stepSeconds = STEP;

  get you(): SimRobot {
    return this.robots[0]!;
  }
  get mechanisms(): Mechanisms {
    return this.you.mechanisms;
  }
  get alliance(): Alliance {
    return this.you.alliance;
  }
  get calibration(): Calibration {
    return this.you.calibration;
  }

  /** Every ball and robot back to the start, with full batteries. Extra robots leave the field. */
  reset(): void {
    this.setUp([{ alliance: this.alliance, start: startPose(this.season, this.alliance, this.profile.values.length) }]);
  }

  /** Sets up a match. The first robot is yours and keeps its own numbers. */
  setUp([you, ...others]: readonly [{ alliance: Alliance; station?: 1 | 2; start: RobotPose; charge?: number; seed?: number }, ...RobotSetup[]]): void {
    while (this.robots.length > 1) this.robots.pop()!.remove();
    this.you.alliance = you.alliance;
    this.you.station = you.station ?? 1;
    this.you.mechanisms.reseed(you.seed ?? 1);
    for (const [i, setup] of others.entries()) this.robots.push(new SimRobot(this.world, this.game, setup, (you.seed ?? 1) * 31 + i + 2));
    const balls = this.game.setUp(this.robots.map((r) => r.alliance));
    this.robots.forEach((robot, i) => robot.start(i === 0 ? you.start : others[i - 1]!.start, balls[i]!, i === 0 ? you.charge : 1));
    this.leftover = 0;
  }

  setAlliance(alliance: Alliance): void {
    this.you.alliance = alliance;
    this.reset();
  }

  setProfile(profile: RobotProfile): void {
    const old = this.profile.values;
    const now = profile.values;
    this.profile = profile;
    this.you.setValues(now);
    this.world.balls.setSettings(now);
    this.game.setSettings(now);
    // A bigger robot might not fit where the old one stood.
    if (old.length !== now.length || old.width !== now.width || old.height !== now.height) this.reset();
  }

  /** What the wheels are asked to do for this input, with slow mode and field-relative driving applied. */
  command(input: DriverInput, robot = this.you, fieldRelative = this.fieldRelative): DriveCommand {
    const scale = input.slow ? robot.values.slowSpeed / 100 : 1;
    const command = { forward: input.forward * scale, strafe: input.strafe * scale, turn: input.turn * scale };
    // Drivers stand behind their own wall and look across the field.
    return fieldRelative ? fieldToRobot(command, robot.chassis.heading, robot.alliance === 'red' ? 0 : Math.PI) : command;
  }

  ordersFrom(input: DriverInput, robot = this.you, fieldRelative = this.fieldRelative): Orders {
    return { ...this.command(input, robot, fieldRelative), intake: input.intake, launch: input.launch };
  }

  /** Runs the clock forward for driving alone. */
  advance(seconds: number, input: DriverInput): void {
    this.run(seconds, () => this.step([this.ordersFrom(input)]));
  }

  /** Calls `step` as often as this much time needs. Physics always uses the same step, whatever the screen's speed. */
  run(seconds: number, step: () => void): void {
    this.leftover += Math.min(seconds, LONGEST_FRAME);
    while (this.leftover >= STEP) {
      step();
      this.leftover -= STEP;
    }
  }

  /** One physics step, with orders for each robot. */
  step(orders: readonly Orders[]): void {
    this.robots.forEach((robot, i) => robot.act(orders[i] ?? STAND_STILL, STEP));
    this.world.stepPowers(this.robots.map(({ orders: o }) => o.powers ?? wheelPowers(o)));
    this.game.step(STEP);
  }

  /** Returns why it could not, or null. */
  place(kind: PlaceKind, robot = this.you): string | null {
    return robot.mechanisms.place(kind, robot.pose);
  }

  /** Returns why it could not, or null. */
  enterNectar(alliance = this.alliance): string | null {
    return this.game.enterNectar(alliance, this.onField);
  }

  /** What the referee sees of the robots. */
  get onField() {
    return this.robots.map((r) => ({ alliance: r.alliance, ...r.chassis.footprint }));
  }

  /** Where to draw a ball. */
  shownBall(ball: Ball, poses: readonly RobotPose[]): Vec3 {
    if (ball.state === 'held') {
      const i = this.robots.findIndex((r) => r.held.includes(ball));
      if (i >= 0) return this.robots[i]!.mechanisms.heldPosition(ball, poses[i]!);
    }
    const share = this.leftover / STEP;
    const { before, position } = ball;
    return [0, 1, 2].map((i) => before[i]! + (position[i]! - before[i]!) * share) as unknown as Vec3;
  }

  /** Where to draw your robot: between the last two steps, so it looks smooth on any screen. */
  get shownPose(): RobotPose {
    return this.you.shownPose(this.leftover / STEP);
  }

  /** What to draw right now. */
  get frame(): Frame {
    const poses = this.robots.map((r) => r.shownPose(this.leftover / STEP));
    return {
      robots: this.robots.map((r, i) => ({ pose: poses[i]!, aim: r.mechanisms.launchHeading(poses[i]!) })),
      balls: this.world.balls.all.map((b) => this.shownBall(b, poses)),
      hives: { red: this.game.hives.red.degrees, blue: this.game.hives.blue.degrees },
    };
  }
}
