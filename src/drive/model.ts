import { toWheels, type Wheels } from './mecanum';

/**
 * How the robot moves for given motor powers. No collisions and no graphics.
 *
 * Each wheel is a motor whose push fades as it speeds up, limited by tire grip.
 * The four pushes add up through the mecanum math. Forces are divided by the
 * robot's mass, so everything here is in inches, seconds and radians.
 */

/** Guesses about the battery and motors, not measurements. */
export const BATTERY = {
  fullVolts: 13.2,
  emptyVolts: 11.6,
  ampHours: 3,
  ohms: 0.1,
  /** Current one drive motor draws when it is held still at full power. */
  stallAmps: 9,
} as const;

/** Physics steps per second. */
export const STEP = 1 / 120;
const SUBSTEPS = 8;

export interface DriveConstants {
  /** Wheel surface speed with no load on a full battery, in/s. */
  freeSpeed: number;
  /** Acceleration from all four motors at a standstill, before grip limits it, in/s². */
  stallAccel: number;
  /** Most acceleration the tires can hold, in/s². */
  gripAccel: number;
  /** Slowdown from rolling, in/s². */
  rollDrag: number;
  strafeDrag: number;
  /** Extra loss when moving sideways that grows with speed, 1/s. */
  strafeLoss: number;
  /** Wheel surface speed per inch per second of sideways speed. 1 unless the rollers slide a lot. */
  strafeRatio: number;
  /** How hard the motors brake at zero power. 0 is free rolling. */
  brake: number;
  /** Share of the rolling slowdown left at zero power. */
  coastDrag: number;
  /** Wheel surface speed per radian per second of turning, in. */
  turnRadius: number;
  /** Extra loss when turning, from the tires scrubbing, 1/s. */
  turnLoss: number;
  /** Turning inertia divided by mass, in². */
  spin: number;
}

/** Speeds as the robot sees them. Right and clockwise are positive. */
export interface Motion {
  forward: number;
  strafe: number;
  turn: number;
}

export interface Battery {
  volts: number;
  /** 1 is full. */
  charge: number;
}

export interface DriveStep {
  motion: Motion;
  battery: Battery;
  slipping: readonly [boolean, boolean, boolean, boolean];
  /** Surface speed of each wheel, in/s. A slipping wheel turns faster than the robot moves. */
  wheelSpeeds: Wheels;
}

export const AT_REST: Motion = { forward: 0, strafe: 0, turn: 0 };
export const FULL_BATTERY: Battery = { volts: BATTERY.fullVolts, charge: 1 };

export function restingVolts(charge: number): number {
  return BATTERY.emptyVolts + (BATTERY.fullVolts - BATTERY.emptyVolts) * Math.max(0, charge);
}

/** The least power that moves the robot from a standstill on a full battery, for each way it can move. */
export function startPower(c: DriveConstants): Motion {
  const roll = c.rollDrag / c.stallAccel;
  return { forward: roll, strafe: c.strafeDrag / (c.stallAccel * c.strafeRatio), turn: roll };
}

const isOff = (power: number) => Math.abs(power) < 1e-3;

export function stepDrive(c: DriveConstants, motion: Motion, battery: Battery, powers: Wheels, dt = STEP): DriveStep {
  const h = dt / SUBSTEPS;
  const [p0, p1, p2, p3] = powers;
  const mostPush = c.gripAccel / c.stallAccel;
  const each = c.stallAccel / 4;
  const arm = c.turnRadius / c.spin;
  const share = isOff(p0) && isOff(p1) && isOff(p2) && isOff(p3) ? c.coastDrag : 1;
  let { forward, strafe, turn } = motion;
  let { volts, charge } = battery;
  let ground = AT_REST;

  // This loop runs about a thousand times per simulated second, so it makes no arrays.
  for (let i = 0; i < SUBSTEPS; i++) {
    ground = { forward, strafe: strafe * c.strafeRatio, turn: turn * c.turnRadius };
    const { forward: f, strafe: s, turn: t } = ground;
    // The same signs as `toWheels`: front left, back left, front right, back right.
    const fl = hold(wantedPush(c, p0, f + s + t, volts), mostPush);
    const bl = hold(wantedPush(c, p1, f - s + t, volts), mostPush);
    const fr = hold(wantedPush(c, p2, f - s - t, volts), mostPush);
    const br = hold(wantedPush(c, p3, f + s - t, volts), mostPush);

    forward += h * each * (fl + bl + fr + br);
    strafe += h * each * c.strafeRatio * (fl - bl - fr + br);
    turn += h * each * arm * (fl + bl - fr - br);

    // Rolling drag can stop the robot but never push it backward.
    const speed = Math.hypot(forward, strafe);
    if (speed > 0) {
      forward = towardZero(forward, (h * share * c.rollDrag * Math.abs(forward)) / speed);
      strafe = towardZero(strafe, (h * share * c.strafeDrag * Math.abs(strafe)) / speed);
    }
    turn = towardZero(turn, h * share * c.rollDrag * arm);
    // Losses that grow with speed. Dividing keeps large ones stable.
    strafe /= 1 + h * c.strafeLoss;
    turn /= 1 + h * c.turnLoss;

    // A wheel at zero power uses no current, because its power is zero here.
    const amps = Math.max(0, BATTERY.stallAmps * (p0 * fl + p1 * bl + p2 * fr + p3 * br));
    charge = Math.max(0, charge - (amps * h) / 3600 / BATTERY.ampHours);
    volts = restingVolts(charge) - amps * BATTERY.ohms;
  }

  const speeds = toWheels(ground);
  const slipping = (w: 0 | 1 | 2 | 3) => Math.abs(wantedPush(c, powers[w], speeds[w], volts)) > mostPush;
  const slips = [slipping(0), slipping(1), slipping(2), slipping(3)] as const;
  const surface = (w: 0 | 1 | 2 | 3): number => {
    if (!slips[w]) return speeds[w];
    if (isOff(powers[w])) return 0;
    // The motor speeds up until its push is down to what the tire can hold.
    const free = (powers[w] * volts) / BATTERY.fullVolts;
    return (free - Math.sign(free - speeds[w] / c.freeSpeed) * mostPush) * c.freeSpeed;
  };
  return {
    motion: { forward, strafe, turn },
    battery: { volts, charge },
    slipping: slips,
    wheelSpeeds: [surface(0), surface(1), surface(2), surface(3)],
  };
}

/** What the motor would push with unlimited grip, as a share of its stall push. */
function wantedPush(c: DriveConstants, power: number, groundSpeed: number, volts: number): number {
  const speed = groundSpeed / c.freeSpeed;
  return isOff(power) ? -c.brake * speed : (power * volts) / BATTERY.fullVolts - speed;
}

function hold(push: number, most: number): number {
  return push > most ? most : push < -most ? -most : push;
}

function towardZero(value: number, amount: number): number {
  return Math.abs(value) <= amount ? 0 : value - Math.sign(value) * amount;
}
