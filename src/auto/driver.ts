import { turnBetween } from '../drive/angles';
import { STAND_STILL, type Orders, type SimRobot } from '../drive/robot';
import type { Driver, Match } from '../match/match';
import type { RobotPose } from '../season/types';
import { PathFollower, type Limits } from './follower';
import { limitsOf, patience, toSteps, type AutoPlan, type Step } from './plan';

/** How far off things are in one run. All zero is a perfect run. */
export interface Errors {
  /** Where the robot really stands at the start, compared to the plan. */
  startX: number;
  startY: number;
  startHeading: number;
  /** Battery charge, from 0 to 1. */
  charge: number;
  /** Wheel slip: how much the robot misjudges its own distances, as a share. */
  slipForward: number;
  slipStrafe: number;
  /** Degrees the heading sensor drifts by every second. */
  headingDrift: number;
}
export const NO_ERRORS: Errors = { startX: 0, startY: 0, startHeading: 0, charge: 1, slipForward: 0, slipStrafe: 0, headingDrift: 0 };

/**
 * Where the robot thinks it is. Like a real one, it adds up its own movements
 * from where the plan says it started, so its mistakes grow.
 */
export class MeasuredPose {
  x: number;
  y: number;
  /** Degrees. */
  heading: number;
  private last: RobotPose | null = null;

  constructor(start: RobotPose, private readonly errors: Errors) {
    this.x = start.x;
    this.y = start.y;
    this.heading = start.headingDegrees;
  }

  update(real: RobotPose, seconds: number): void {
    const last = this.last ?? real;
    this.last = real;
    const turned = turnBetween(last.headingDegrees, real.headingDegrees);
    const h = ((last.headingDegrees + turned / 2) * Math.PI) / 180;
    const dx = real.x - last.x;
    const dy = real.y - last.y;
    const forward = (dx * Math.cos(h) + dy * Math.sin(h)) * (1 + this.errors.slipForward);
    const left = (dy * Math.cos(h) - dx * Math.sin(h)) * (1 + this.errors.slipStrafe);
    const change = turned + (this.last ? this.errors.headingDrift * seconds : 0);
    const believed = ((this.heading + change / 2) * Math.PI) / 180;
    this.x += forward * Math.cos(believed) - left * Math.sin(believed);
    this.y += forward * Math.sin(believed) + left * Math.cos(believed);
    this.heading += change;
  }
}

/** Runs an autonomous plan the way the exported Java does. */
export class AutoDriver implements Driver {
  /** The step it is on, or the number of steps when it is finished. */
  index = 0;
  /** When it got through the whole plan, in seconds since the start of the match. */
  finishedAt: number | null = null;
  private readonly steps: readonly Step[];
  private readonly limits: Limits;
  private readonly follower: PathFollower;
  private readonly measured: MeasuredPose;
  private time = 0;
  private intake = false;
  private marksDone = 0;
  /** Balls on board when a launch or place began. */
  private had = 0;

  constructor(readonly plan: AutoPlan, robot: SimRobot, errors: Errors = NO_ERRORS) {
    this.limits = limitsOf(robot.values, robot.calibration);
    this.steps = toSteps(plan, this.limits);
    this.follower = new PathFollower(this.limits);
    this.measured = new MeasuredPose(startOf(plan), errors);
    this.had = plan.points.length && robot.held.length;
  }

  get finished(): boolean {
    return this.index >= this.steps.length;
  }

  orders(robot: SimRobot, match: Match): Orders {
    const seconds = match.sim.stepSeconds;
    this.measured.update(robot.pose, seconds);
    let step = this.steps[this.index];
    while (step && this.isOver(step, robot)) {
      this.index += 1;
      this.time = 0;
      this.marksDone = 0;
      this.had = robot.held.length;
      step = this.steps[this.index];
      if (step?.kind === 'act' && step.action.kind === 'intake') this.intake = step.action.on;
    }
    if (!step) this.finishedAt ??= match.time;
    const orders: Orders = { ...STAND_STILL, intake: this.intake, powers: this.hold(robot) };
    if (step?.kind === 'drive') {
      for (const { at, action } of step.marks.slice(this.marksDone)) {
        if (this.time < at) break;
        this.marksDone += 1;
        if (action.kind === 'intake') this.intake = action.on;
      }
    } else if (step?.action.kind === 'launch') {
      orders.launch = robot.held.length > this.had - step.action.count;
    } else if (step?.action.kind === 'place' && robot.held.length > this.had - step.action.count) {
      orders.place = step.action.ball;
    } else if (step?.action.kind === 'intake' && this.time === 0) {
      this.intake = step.action.on;
      orders.intake = this.intake;
    }
    this.time += seconds;
    return orders;
  }

  private isOver(step: Step, robot: SimRobot): boolean {
    const { time } = this;
    if (step.kind === 'drive') return this.follower.isDone(step.drive, time, this.measured.x, this.measured.y, this.heading);
    const { action } = step;
    if (action.kind === 'intake') return time > 0;
    if (action.kind !== 'wait' && (!robot.held.length || robot.held.length <= this.had - action.count)) return true;
    return time >= patience(action, robot.values);
  }

  private get heading(): number {
    return (this.measured.heading * Math.PI) / 180;
  }

  /** Follows the current drive, or holds still where the last one ended. */
  private hold(robot: SimRobot): NonNullable<Orders['powers']> {
    const step = this.steps[this.index];
    let drive = step?.kind === 'drive' ? step.drive : null;
    let time = this.time;
    if (!drive) {
      const last = this.steps.slice(0, this.index).findLast((s) => s.kind === 'drive');
      if (last?.kind !== 'drive') return [0, 0, 0, 0]; // It has not moved yet.
      drive = last.drive;
      time = drive.duration;
    }
    this.follower.update(drive, time, this.measured.x, this.measured.y, this.heading, robot.chassis.battery.volts);
    return [...this.follower.powers];
  }
}

export function startOf({ points }: AutoPlan): RobotPose {
  const { x, y, headingDegrees } = points[0]!;
  return { x, y, headingDegrees };
}
