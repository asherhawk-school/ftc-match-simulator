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

const isOff = (power: number) => Math.abs(power) < 1e-3;

export function stepDrive(c: DriveConstants, motion: Motion, battery: Battery, powers: Wheels, dt = STEP): DriveStep {
  const h = dt / SUBSTEPS;
  let { forward, strafe, turn } = motion;
  let { volts, charge } = battery;
  const mostPush = c.gripAccel / c.stallAccel;
  const allOff = powers.every(isOff);
  const slipping: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  let ground: Wheels = [0, 0, 0, 0];

  for (let i = 0; i < SUBSTEPS; i++) {
    ground = toWheels({ forward, strafe: strafe * c.strafeRatio, turn: turn * c.turnRadius });
    let amps = 0;
    // Push of each wheel, as a share of its stall push.
    const push = powers.map((power, w) => {
      const speed = ground[w]! / c.freeSpeed;
      const wanted = isOff(power) ? -c.brake * speed : (power * volts) / BATTERY.fullVolts - speed;
      slipping[w] = Math.abs(wanted) > mostPush;
      const held = Math.max(-mostPush, Math.min(mostPush, wanted));
      if (!isOff(power)) amps += BATTERY.stallAmps * power * held;
      return held;
    }) as unknown as Wheels;
    const [fl, bl, fr, br] = push;
    const each = c.stallAccel / 4;

    forward += h * each * (fl + bl + fr + br);
    strafe += h * each * c.strafeRatio * (fl - bl - fr + br);
    turn += h * each * (fl + bl - fr - br) * (c.turnRadius / c.spin);

    // Rolling drag can stop the robot but never push it backward.
    const share = allOff ? c.coastDrag : 1;
    const speed = Math.hypot(forward, strafe);
    if (speed > 0) {
      forward = towardZero(forward, h * share * c.rollDrag * Math.abs(forward / speed));
      strafe = towardZero(strafe, h * share * c.strafeDrag * Math.abs(strafe / speed));
    }
    turn = towardZero(turn, h * share * c.rollDrag * (c.turnRadius / c.spin));
    // Losses that grow with speed. Dividing keeps large ones stable.
    strafe /= 1 + h * c.strafeLoss;
    turn /= 1 + h * c.turnLoss;

    charge = Math.max(0, charge - (Math.max(0, amps) * h) / 3600 / BATTERY.ampHours);
    volts = restingVolts(charge) - Math.max(0, amps) * BATTERY.ohms;
  }

  const wheelSpeeds = ground.map((v, w) => {
    if (!slipping[w]) return v;
    if (isOff(powers[w]!)) return 0;
    // The motor speeds up until its push is down to what the tire can hold.
    const free = (powers[w]! * volts) / BATTERY.fullVolts;
    return (free - Math.sign(free - v / c.freeSpeed) * mostPush) * c.freeSpeed;
  }) as unknown as Wheels;
  return { motion: { forward, strafe, turn }, battery: { volts, charge }, slipping, wheelSpeeds };
}

function towardZero(value: number, amount: number): number {
  return Math.abs(value) <= amount ? 0 : value - Math.sign(value) * amount;
}
