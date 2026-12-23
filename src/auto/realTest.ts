import { turnBetween } from '../drive/angles';
import type { ExportSettings, SettingKey } from '../export/settings';
import type { RobotPose } from '../season/types';
import type { AutoPlan, PathPoint } from './plan';

/** How close the real robot has to end to the simulated one, in inches. From the build plan, stage 7. */
export const CLOSE = 3;
/** GUESS. How far off the heading may be, in degrees. */
export const CLOSE_TURN = 5;

const point = (x: number, y: number, headingDegrees: number, more: Partial<PathPoint> = {}): PathPoint => ({ x, y, headingDegrees, before: null, after: null, power: 30, actions: [], ...more });

/** Short, slow paths to try on a real robot, in this order. They stay in open space on the red side. */
export const TEST_PATHS: readonly Omit<AutoPlan, 'id'>[] = [
  { name: 'Test 1 straight', alliance: 'red', test: true, points: [point(-55, -45, 0), point(-31, -45, 0)] },
  { name: 'Test 2 turn', alliance: 'red', test: true, points: [point(-45, -45, 0), point(-45, -45, 90)] },
  { name: 'Test 3 strafe', alliance: 'red', test: true, points: [point(-45, -33, 0), point(-45, -57, 0)] },
  { name: 'Test 4 curve', alliance: 'red', test: true, points: [point(-55, -55, 0, { after: [16, 0] }), point(-35, -31, 90, { before: [0, -14] })] },
];

/** An end position the way you measure it: from where the robot started and the way it faced. */
export interface Moved {
  ahead: number;
  left: number;
  /** Degrees counterclockwise. */
  turned: number;
}

export function movedFrom(start: RobotPose, end: RobotPose): Moved {
  const h = (start.headingDegrees * Math.PI) / 180;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return { ahead: dx * Math.cos(h) + dy * Math.sin(h), left: dy * Math.cos(h) - dx * Math.sin(h), turned: turnBetween(start.headingDegrees, end.headingDegrees) };
}

export interface Comparison {
  /** Inches between the real and the simulated end. */
  off: number;
  offTurn: number;
  passed: boolean;
  advice: string[];
  /** A number that would make up for the difference. */
  fix: { key: SettingKey; label: string; from: number; to: number } | null;
}

/** Compares a real run with the simulated one, and says what to correct. */
export function compareRuns(simulated: Moved, real: Moved, settings: ExportSettings): Comparison {
  const off = Math.hypot(real.ahead - simulated.ahead, real.left - simulated.left);
  const offTurn = Math.abs(turnBetween(simulated.turned, real.turned));
  const passed = off <= CLOSE && offTurn <= CLOSE_TURN;
  const advice: string[] = [];
  let fix: Comparison['fix'] = null;
  const wheels = settings.position === 'encoders';
  const straight = Math.abs(simulated.turned) < 5;
  const forward = straight && Math.abs(simulated.ahead) > 12 && Math.abs(simulated.left) < 3;
  const sideways = straight && Math.abs(simulated.left) > 12 && Math.abs(simulated.ahead) < 3;
  if (offTurn > CLOSE_TURN) {
    advice.push(wheels
      ? 'It faces the wrong way. Check which way the hub\'s logo and USB ports face, and that no wheel turns backward.'
      : 'It faces the wrong way. Check that the Pinpoint is mounted flat, and that no wheel turns backward.');
  }
  const [went, planned] = forward ? [real.ahead, simulated.ahead] : [real.left, simulated.left];
  const share = went / planned;
  if ((forward || sideways) && share < 0.25) {
    advice.push(share < -0.25 ? 'It went the opposite way. Run the Wheel check first.' : 'It hardly moved. Check that the wheels turn freely and that every motor is plugged in.');
  } else if ((forward || sideways) && Math.abs(went - planned) > 0.5) {
    // The robot stopped where its sensors said the end was, so the sensors measure too much or too little.
    if (wheels) {
      const key = forward ? 'wheelDiameter' : 'strafeShare';
      const from = settings[key];
      fix = { key, label: forward ? 'Wheel diameter' : 'Sideways distance per wheel distance', from, to: Math.round(from * share * 1000) / 1000 };
      if (forward && Math.abs(share - 1) > 0.2) advice.push('That is a big difference. Check the encoder counts per wheel turn before you change the wheel diameter.');
    } else advice.push(`The ${forward ? 'forward' : 'sideways'} pod measures ${share < 1 ? 'too much' : 'too little'}. Check the pod type and that its wheel presses on the floor.`);
  }
  const drift = forward ? Math.abs(real.left - simulated.left) : sideways ? Math.abs(real.ahead - simulated.ahead) : 0;
  if (drift > 1.5) advice.push(`It drifted ${drift.toFixed(1)} inches to the side. Check for a wheel that drags or slips, and that all four rollers make an X from above.`);
  if (!passed && !advice.length && !fix) advice.push('Pass the straight, turn and strafe tests first. Then try this one again.');
  return { off, offTurn, passed, advice, fix };
}
