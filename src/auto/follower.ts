/**
 * Path following. `src/export/java/PathFollower.java` is the same math line for
 * line, so the real robot drives the way it does here. Change both together:
 * the export test compares their motor powers.
 *
 * Inches, seconds and radians. x and y are the simulator's field coordinates,
 * and headings are counterclockwise from +x.
 */

/** What the robot can do. Comes from the numbers on the Robot screen. */
export interface Limits {
  /** Inches per second at full power. */
  topSpeed: number;
  strafeSpeed: number;
  /** Radians per second at full power. */
  turnSpeed: number;
  /** Seconds the robot takes to follow a change in power. A third of the time to full speed. */
  response: number;
  /** Most speeding up and slowing down to plan for, in inches per second squared. */
  speedUp: number;
  slowDown: number;
  /** Least power that moves the robot from a standstill, from 0 to 1. */
  startForward: number;
  startStrafe: number;
  startTurn: number;
}

/** Points worked out along each curve. */
const SAMPLES = 40;
/** Share of the power that plans may use. The rest is for fixing errors. */
const PLANNED_SHARE = 0.88;
/** Most sideways push to plan for in curves, in inches per second squared. Sharp corners get slow by themselves. */
const CURVE_PUSH = 90;
/** Speed to fix an error with, for each inch or radian of it. */
const FIX_POSITION = 4;
const FIX_HEADING = 5;
/** The power that overcomes friction fades in up to this speed, so it does not flip back and forth at a standstill. */
const START_FADE = 2;
const START_FADE_TURN = 0.12;
/** A drive is done when it is this close, or after waiting this long for it. */
const CLOSE_ENOUGH = 0.75;
const CLOSE_ENOUGH_HEADING = 0.03;
const SETTLE_TIME = 0.6;
/** Volts the speeds were measured at. */
const FULL_VOLTS = 13.2;

/** One drive from standing still to standing still, along one or more curves. */
export class Drive {
  /** Seconds the plan takes. */
  duration = 0;
  readonly time: number[] = [];
  readonly speed: number[] = [];
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly heading: number[] = [];
  private readonly power: number[] = [];
  /** The sample each curve ends at. */
  private readonly ends: number[] = [];

  constructor(x: number, y: number, headingDegrees: number) {
    this.x.push(x);
    this.y.push(y);
    this.heading.push((headingDegrees * Math.PI) / 180);
    this.power.push(1);
  }

  /** Adds a Bezier curve with two control points. `power` is from 0 to 1. The robot turns the short way. */
  curveTo(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, headingDegrees: number, power: number): this {
    const first = this.x.length - 1;
    const x0 = this.x[first]!;
    const y0 = this.y[first]!;
    const startHeading = this.heading[first]!;
    const turn = shortTurn((headingDegrees * Math.PI) / 180 - startHeading);
    const along: number[] = [0];
    for (let i = 1; i <= SAMPLES; i++) {
      const u = i / SAMPLES;
      const v = 1 - u;
      this.x.push(v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3);
      this.y.push(v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3);
      this.power.push(power);
      const dx = this.x[first + i]! - this.x[first + i - 1]!;
      const dy = this.y[first + i]! - this.y[first + i - 1]!;
      along.push(along[i - 1]! + Math.sqrt(dx * dx + dy * dy));
    }
    const length = along[SAMPLES]!;
    for (let i = 1; i <= SAMPLES; i++) {
      const share = length > 0.01 ? along[i]! / length : i / SAMPLES;
      this.heading.push(startHeading + turn * share * share * (3 - 2 * share));
    }
    this.ends.push(this.x.length - 1);
    return this;
  }

  /** Adds a straight line. */
  lineTo(x3: number, y3: number, headingDegrees: number, power: number): this {
    const x0 = this.x[this.x.length - 1]!;
    const y0 = this.y[this.y.length - 1]!;
    return this.curveTo(x0 + (x3 - x0) / 3, y0 + (y3 - y0) / 3, x3 + (x0 - x3) / 3, y3 + (y0 - y3) / 3, x3, y3, headingDegrees, power);
  }

  /** Works out how fast to go everywhere. Call once, after the last curve. */
  plan(limits: Limits): this {
    const count = this.x.length;
    // Turning counts as distance too, so one set of rules covers driving, turning and both at once.
    const reach = limits.topSpeed / limits.turnSpeed;
    const step: number[] = [];
    const full: number[] = [];
    const most: number[] = [];
    for (let i = 0; i < count; i++) most.push(limits.topSpeed);
    for (let i = 0; i < count - 1; i++) {
      const dx = this.x[i + 1]! - this.x[i]!;
      const dy = this.y[i + 1]! - this.y[i]!;
      const turn = this.heading[i + 1]! - this.heading[i]!;
      const distance = Math.sqrt(dx * dx + dy * dy + reach * reach * turn * turn);
      step.push(distance);
      // Speed in this direction at the power this curve may use.
      const cos = Math.cos(this.heading[i]!);
      const sin = Math.sin(this.heading[i]!);
      const effort = Math.abs(dx * cos + dy * sin) / limits.topSpeed + Math.abs(dx * sin - dy * cos) / limits.strafeSpeed + Math.abs(turn) / limits.turnSpeed;
      full.push(effort > 1e-9 ? (this.power[i + 1]! * distance) / effort : limits.topSpeed);
      most[i] = Math.min(most[i]!, PLANNED_SHARE * full[i]!);
      most[i + 1] = Math.min(most[i + 1]!, PLANNED_SHARE * full[i]!);
    }
    // Slow down where the direction changes.
    for (let i = 1; i < count - 1; i++) {
      const a = step[i - 1]!;
      const b = step[i]!;
      if (a < 1e-9 || b < 1e-9) continue;
      const dx = (this.x[i + 1]! - this.x[i]!) / b - (this.x[i]! - this.x[i - 1]!) / a;
      const dy = (this.y[i + 1]! - this.y[i]!) / b - (this.y[i]! - this.y[i - 1]!) / a;
      const turn = reach * ((this.heading[i + 1]! - this.heading[i]!) / b - (this.heading[i]! - this.heading[i - 1]!) / a);
      const change = Math.sqrt(dx * dx + dy * dy + turn * turn);
      if (change > 1e-9) most[i] = Math.min(most[i]!, Math.sqrt((CURVE_PUSH * Math.min(a, b)) / change));
    }
    // Speed up from a standstill, then make sure there is always room to slow down again.
    this.speed.length = 0;
    this.speed.push(0);
    for (let i = 0; i < count - 1; i++) {
      const v = this.speed[i]!;
      const push = Math.max(0, Math.min(limits.speedUp, (full[i]! - v) / limits.response));
      this.speed.push(Math.min(most[i + 1]!, Math.sqrt(v * v + 2 * push * step[i]!)));
    }
    this.speed[count - 1] = 0;
    for (let i = count - 2; i >= 0; i--) {
      const v = this.speed[i + 1]!;
      this.speed[i] = Math.min(this.speed[i]!, Math.sqrt(v * v + 2 * limits.slowDown * step[i]!));
    }
    this.time.length = 0;
    this.time.push(0);
    for (let i = 0; i < count - 1; i++) {
      const both = this.speed[i]! + this.speed[i + 1]!;
      this.time.push(this.time[i]! + (both > 1e-9 ? (2 * step[i]!) / both : 0));
    }
    this.duration = this.time[count - 1]!;
    return this;
  }

  /** Seconds until the plan reaches the end of a curve. The first curve is number 0. */
  timeAtEndOf(curve: number): number {
    return this.time[this.ends[curve]!]!;
  }
}

/** Works out wheel powers that keep the robot on a drive. */
export class PathFollower {
  // Where the robot should be right now.
  targetX = 0;
  targetY = 0;
  targetHeading = 0;
  private speedX = 0;
  private speedY = 0;
  private speedTurn = 0;
  private pushX = 0;
  private pushY = 0;
  private pushTurn = 0;
  /** Front left, back left, front right, back right. */
  readonly powers: [number, number, number, number] = [0, 0, 0, 0];

  /** No wheel gets more than `mostPower`, from 0 to 1, however far off the robot is. */
  constructor(private readonly limits: Limits, private readonly mostPower = 1) {}

  /** Where the plan is, `time` seconds after it started. */
  aim(drive: Drive, time: number): void {
    const last = drive.x.length - 1;
    let i = 0;
    while (i < last - 1 && drive.time[i + 1]! <= time) i++;
    const start = drive.time[i]!;
    const span = drive.time[i + 1]! - start;
    if (time >= drive.duration || span <= 0) {
      this.targetX = drive.x[last]!;
      this.targetY = drive.y[last]!;
      this.targetHeading = drive.heading[last]!;
      this.speedX = 0;
      this.speedY = 0;
      this.speedTurn = 0;
      this.pushX = 0;
      this.pushY = 0;
      this.pushTurn = 0;
      return;
    }
    const v0 = drive.speed[i]!;
    const v1 = drive.speed[i + 1]!;
    const step = ((v0 + v1) / 2) * span;
    const push = (v1 - v0) / span;
    const t = Math.max(0, time - start);
    const share = (v0 * t + (push * t * t) / 2) / step;
    const speed = v0 + push * t;
    const dx = drive.x[i + 1]! - drive.x[i]!;
    const dy = drive.y[i + 1]! - drive.y[i]!;
    const turn = drive.heading[i + 1]! - drive.heading[i]!;
    this.targetX = drive.x[i]! + dx * share;
    this.targetY = drive.y[i]! + dy * share;
    this.targetHeading = drive.heading[i]! + turn * share;
    this.speedX = (dx / step) * speed;
    this.speedY = (dy / step) * speed;
    this.speedTurn = (turn / step) * speed;
    this.pushX = (dx / step) * push;
    this.pushY = (dy / step) * push;
    this.pushTurn = (turn / step) * push;
  }

  /** Sets `powers` from where the robot is. Keep calling it after the drive ends to hold still. */
  update(drive: Drive, time: number, x: number, y: number, heading: number, volts: number): void {
    this.aim(drive, time);
    const { limits } = this;
    // The planned speed, plus some to fix the error, plus some to change speed.
    const wantX = this.speedX + FIX_POSITION * (this.targetX - x);
    const wantY = this.speedY + FIX_POSITION * (this.targetY - y);
    const wantTurn = this.speedTurn + FIX_HEADING * shortTurn(this.targetHeading - heading);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const forward = wantX * cos + wantY * sin;
    const strafe = wantX * sin - wantY * cos;
    const pushForward = limits.response * (this.pushX * cos + this.pushY * sin);
    const pushStrafe = limits.response * (this.pushX * sin - this.pushY * cos);
    // Forward, right and clockwise are positive from here on.
    const f = toPower(forward, pushForward, limits.topSpeed, limits.startForward, START_FADE);
    const s = toPower(strafe, pushStrafe, limits.strafeSpeed, limits.startStrafe, START_FADE);
    const t = toPower(-wantTurn, -limits.response * this.pushTurn, limits.turnSpeed, limits.startTurn, START_FADE_TURN);
    const boost = FULL_VOLTS / Math.max(9, volts);
    const fl = (f + s + t) * boost;
    const bl = (f - s + t) * boost;
    const fr = (f - s - t) * boost;
    const br = (f + s - t) * boost;
    const largest = Math.max(this.mostPower, Math.max(Math.max(Math.abs(fl), Math.abs(bl)), Math.max(Math.abs(fr), Math.abs(br))));
    const scale = this.mostPower / largest;
    this.powers[0] = fl * scale;
    this.powers[1] = bl * scale;
    this.powers[2] = fr * scale;
    this.powers[3] = br * scale;
  }

  /** Whether the robot arrived, or has waited long enough. */
  isDone(drive: Drive, time: number, x: number, y: number, heading: number): boolean {
    if (time < drive.duration) return false;
    if (time > drive.duration + SETTLE_TIME) return true;
    const last = drive.x.length - 1;
    const dx = drive.x[last]! - x;
    const dy = drive.y[last]! - y;
    const turn = shortTurn(drive.heading[last]! - heading);
    return Math.sqrt(dx * dx + dy * dy) < CLOSE_ENOUGH && Math.abs(turn) < CLOSE_ENOUGH_HEADING;
  }
}

/** The power for a speed: enough to overcome friction, to hold the speed, and to change it. */
function toPower(speed: number, change: number, top: number, start: number, fade: number): number {
  const friction = start * Math.max(-1, Math.min(1, speed / fade));
  return friction + ((1 - start) * speed + change) / top;
}

/** The same turn, but never more than half way around. */
export function shortTurn(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
