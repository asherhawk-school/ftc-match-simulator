import type { RobotValues } from '../robot/profile';
import { AT_REST, BATTERY, FULL_BATTERY, STEP, stepDrive, type DriveConstants, type Motion } from './model';
import { wheelPowers, type DriveCommand } from './mecanum';

const G = 386.09; // in/s²
/** "Full speed" means this share of top speed. The last bit takes very long to reach. */
export const FULL_SPEED = 0.95;
/** Grip above this is more than a mecanum wheel is likely to have, so a number is probably wrong. */
const UNLIKELY_GRIP = 1.3;

export interface Calibration {
  constants: DriveConstants;
  notes: string[];
}

/** Finds the model constants that make the simulated robot drive like the measured one. */
export function calibrate(v: RobotValues): Calibration {
  const notes: string[] = [];
  const startShare = v.startPower / 100;
  // Holding top speed takes a little current, which lowers the battery a little.
  const sag = (4 * BATTERY.stallAmps * BATTERY.ohms) / BATTERY.fullVolts;

  // Speeding up or stopping this fast needs at least this much grip, with some spare for losses.
  const needed = 1.4 * Math.max((FULL_SPEED * v.topSpeed) / v.timeToFull, v.topSpeed ** 2 / (2 * v.stopDistance));
  const gripAccel = Math.max(v.grip * G, needed);
  if (needed > UNLIKELY_GRIP * G) {
    notes.push('These numbers need more grip than mecanum wheels usually have. Check the time to full speed and the stopping distance.');
  }

  const turnSpeed = (v.turnSpeed * Math.PI) / 180;
  const spin = (v.length ** 2 + v.width ** 2) / 12;
  // The wheels cannot be much further out than the robot's own size. A robot that turns
  // slower than that explains is losing the rest to its tires scrubbing.
  const turnRadius = Math.min(v.topSpeed / turnSpeed, 0.65 * (v.length + v.width));
  if (turnRadius < 0.2 * (v.length + v.width)) {
    notes.push('That is a very fast turn for a robot with this size and top speed. Check the turning speed.');
  }
  const build = (stallAccel: number, brake: number): DriveConstants => {
    // Losses have to stay well inside the grip limit, or the wheels would only spin.
    const rollDrag = Math.min(startShare * stallAccel, 0.15 * gripAccel);
    const freeSpeed = v.topSpeed / (1 - ((1 + sag) * rollDrag) / stallAccel);
    const strafeShare = v.strafeSpeed / freeSpeed;
    let strafePush = (stallAccel * (1 - strafeShare)) / (1 + sag);
    let strafeRatio = 1;
    if (strafePush > 0.5 * gripAccel) {
      // Drag alone cannot explain the slower strafing, so the rest is rollers sliding.
      strafePush = 0.5 * gripAccel;
      strafeRatio = (1 + Math.sqrt(1 - (4 * strafeShare * strafePush * (1 + sag)) / stallAccel)) / (2 * strafeShare);
    }
    const strafeDrag = Math.min(1.5 * rollDrag, strafePush);
    const furthest = rollDrag > 0 ? v.topSpeed ** 2 / (2 * rollDrag) : Infinity;
    const turnPush = Math.min((stallAccel * (1 - (turnSpeed * turnRadius) / freeSpeed)) / (1 + sag), gripAccel);
    return {
      freeSpeed, stallAccel, gripAccel, rollDrag, strafeDrag, strafeRatio, brake, turnRadius,
      strafeLoss: (strafePush - strafeDrag) / v.strafeSpeed,
      coastDrag: Math.min(1, furthest / v.stopDistance),
      turnLoss: Math.max(0, ((turnPush - rollDrag) * turnRadius) / spin / turnSpeed),
      spin,
    };
  };

  // More push always means less time, and more braking always means less distance.
  const fastest = 60 * v.topSpeed; // Keeps the math stable.
  const stallAccel = search(0.5 * (v.topSpeed / v.timeToFull), fastest, (a) => timeToSpeed(build(a, 0), v.topSpeed, v.timeToFull) > v.timeToFull);
  const brake = search(0, fastest / stallAccel, (b) => stoppingDistance(build(stallAccel, b), v.topSpeed, v.stopDistance) > v.stopDistance);
  return { constants: build(stallAccel, brake), notes };
}

export type TestDrive = Pick<RobotValues, 'topSpeed' | 'strafeSpeed' | 'turnSpeed' | 'timeToFull' | 'stopDistance'>;

/** Drives the simulated robot through the same tests a team does with a real one. */
export function testDrive(c: DriveConstants): TestDrive {
  const steady = (command: DriveCommand): Motion => {
    let motion = AT_REST;
    let battery = FULL_BATTERY;
    const powers = wheelPowers(command);
    for (let i = 0; i < 40 / STEP; i++) {
      const next = stepDrive(c, motion, battery, powers);
      const change = Math.abs(next.motion.forward - motion.forward) + Math.abs(next.motion.strafe - motion.strafe) + Math.abs(next.motion.turn - motion.turn);
      motion = next.motion;
      battery = { volts: next.battery.volts, charge: 1 };
      if (change < 1e-7 && i > 10) break;
    }
    return motion;
  };
  const topSpeed = steady({ forward: 1, strafe: 0, turn: 0 }).forward;
  return {
    topSpeed,
    strafeSpeed: steady({ forward: 0, strafe: 1, turn: 0 }).strafe,
    turnSpeed: (steady({ forward: 0, strafe: 0, turn: 1 }).turn * 180) / Math.PI,
    timeToFull: timeToSpeed(c, topSpeed),
    stopDistance: stoppingDistance(c, topSpeed),
  };
}

/** Gives up once it passes `limit` seconds, since the search only needs to know that. */
function timeToSpeed(c: DriveConstants, topSpeed: number, limit = 20): number {
  const goal = FULL_SPEED * topSpeed;
  let motion = AT_REST;
  let battery = FULL_BATTERY;
  for (let t = 0; t <= limit; t += STEP) {
    const next = stepDrive(c, motion, battery, [1, 1, 1, 1]);
    if (next.motion.forward >= goal) return t + (STEP * (goal - motion.forward)) / (next.motion.forward - motion.forward);
    ({ motion, battery } = next);
  }
  return Infinity;
}

/** Gives up once it passes `limit` inches. */
function stoppingDistance(c: DriveConstants, topSpeed: number, limit = 1000): number {
  let motion: Motion = { ...AT_REST, forward: topSpeed };
  let distance = 0;
  for (let t = 0; t < 60 && motion.forward > 0.01 && distance <= limit; t += STEP) {
    motion = stepDrive(c, motion, FULL_BATTERY, [0, 0, 0, 0]).motion;
    distance += motion.forward * STEP;
  }
  return distance;
}

/** Finds where `tooLow` turns false between two limits, moving by ratio so wide ranges stay quick. */
function search(low: number, high: number, tooLow: (x: number) => boolean): number {
  if (!tooLow(low)) return low;
  let a = Math.max(low, high * 1e-6);
  let b = high;
  while (b / a > 1.0005) {
    const middle = Math.sqrt(a * b);
    if (tooLow(middle)) a = middle;
    else b = middle;
  }
  return b;
}
