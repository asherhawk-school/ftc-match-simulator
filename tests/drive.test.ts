import { describe, expect, test } from 'vitest';
import { calibrate, testDrive } from '../src/drive/calibrate';
import { fieldToRobot, wheelPowers } from '../src/drive/mecanum';
import { AT_REST, FULL_BATTERY, stepDrive, type Motion } from '../src/drive/model';
import { placeholderProfile, type RobotValues } from '../src/robot/profile';

const placeholders = placeholderProfile().values;
const { constants } = calibrate(placeholders);

describe('mecanum math', () => {
  test('matches the formulas in the plan', () => {
    expect(wheelPowers({ forward: 0.5, strafe: 0, turn: 0 })).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(wheelPowers({ forward: 0, strafe: 0.5, turn: 0 })).toEqual([0.5, -0.5, -0.5, 0.5]);
    expect(wheelPowers({ forward: 0, strafe: 0, turn: 0.5 })).toEqual([0.5, 0.5, -0.5, -0.5]);
  });

  test('scales all four down together', () => {
    const [fl, bl, fr, br] = wheelPowers({ forward: 1, strafe: 1, turn: 0.5 });
    expect(fl).toBe(1);
    expect([bl, fr, br].map((w) => w * 2.5)).toEqual([0.5, -0.5, 1.5]);
  });

  test('field-relative forward goes away from the driver whichever way the robot faces', () => {
    for (const away of [0, Math.PI]) {
      for (const heading of [0, 0.7, 2, -2.5]) {
        const r = fieldToRobot({ forward: 1, strafe: 0, turn: 0 }, heading, away);
        // Robot forward is `heading`. Robot right is a quarter turn clockwise from it.
        const x = r.forward * Math.cos(heading) + r.strafe * Math.sin(heading);
        const y = r.forward * Math.sin(heading) - r.strafe * Math.cos(heading);
        expect(x).toBeCloseTo(Math.cos(away));
        expect(y).toBeCloseTo(Math.sin(away));
      }
    }
  });
});

describe('calibration', () => {
  const cases: [string, Partial<RobotValues>][] = [
    ['the placeholders', {}],
    ['a slow, heavy robot', { topSpeed: 30, strafeSpeed: 22, turnSpeed: 110, timeToFull: 1.2, stopDistance: 9, weight: 42 }],
    ['a fast robot', { topSpeed: 90, strafeSpeed: 70, turnSpeed: 400, timeToFull: 0.8, stopDistance: 30, weight: 24 }],
    ['a robot that coasts a long way', { stopDistance: 90 }],
    ['a robot that coasts further than drag allows', { stopDistance: 140, startPower: 15 }],
    ['a very hard stop', { stopDistance: 4 }],
    ['a very quick start', { timeToFull: 0.2 }],
    ['a very quick start and very slow strafing', { timeToFull: 0.15, strafeSpeed: 15 }],
    ['a fast robot that turns very slowly', { topSpeed: 95, turnSpeed: 22, length: 8, width: 8 }],
    ['the largest allowed numbers', { topSpeed: 150, strafeSpeed: 150, turnSpeed: 900, timeToFull: 5, stopDistance: 150 }],
    ['the smallest allowed numbers', { topSpeed: 10, strafeSpeed: 5, turnSpeed: 20, timeToFull: 0.1, stopDistance: 1 }],
    ['strafing as fast as driving', { strafeSpeed: 55 }],
    ['very slow strafing', { strafeSpeed: 12 }],
    ['no starting power', { startPower: 0 }],
    ['a small robot', { length: 10, width: 9, turnSpeed: 600 }],
    ['low grip', { grip: 0.3 }],
  ];
  // The plan asks for 10%. The model should land much closer than that.
  test.each(cases)('drives within 2%% of the numbers: %s', (_, change) => {
    const values = { ...placeholders, ...change };
    const result = testDrive(calibrate(values).constants);
    for (const key of ['topSpeed', 'strafeSpeed', 'turnSpeed', 'timeToFull', 'stopDistance'] as const) {
      expect(Math.abs(result[key] / values[key] - 1), `${key}: wanted ${values[key]}, got ${result[key]}`).toBeLessThan(0.02);
    }
  });

  test('says so when the numbers need unlikely grip', () => {
    expect(calibrate(placeholders).notes).toEqual([]);
    expect(calibrate({ ...placeholders, stopDistance: 2 }).notes).toHaveLength(1);
  });
});

describe('drive model', () => {
  const run = (powers: Parameters<typeof stepDrive>[3], seconds: number, start: Motion = AT_REST, battery = FULL_BATTERY) => {
    let step = stepDrive(constants, start, battery, powers);
    for (let t = 1 / 120; t < seconds; t += 1 / 120) step = stepDrive(constants, step.motion, step.battery, powers);
    return step;
  };

  test('push fades as speed rises', () => {
    const early = run([1, 1, 1, 1], 0.1).motion.forward;
    const later = run([1, 1, 1, 1], 0.5).motion.forward - run([1, 1, 1, 1], 0.4).motion.forward;
    expect(later).toBeLessThan(early / 2);
  });

  test('a lower battery means a lower top speed', () => {
    const low = run([1, 1, 1, 1], 3, AT_REST, { volts: 12, charge: 0.2 }).motion.forward;
    expect(low).toBeLessThan(0.95 * run([1, 1, 1, 1], 3).motion.forward);
  });

  test('driving drains the battery and pushing hard lowers its voltage', () => {
    const start = run([1, 1, 1, 1], 0.05);
    expect(start.battery.volts).toBeLessThan(FULL_BATTERY.volts - 1);
    const match = run([1, 1, 1, 1], 150);
    expect(match.battery.charge).toBeLessThan(1);
    expect(match.battery.charge).toBeGreaterThan(0.5);
  });

  test('power below the starting power does not move it', () => {
    expect(run([0.04, 0.04, 0.04, 0.04], 1).motion.forward).toBe(0);
    expect(run([0.08, 0.08, 0.08, 0.08], 1).motion.forward).toBeGreaterThan(0.5);
  });

  test('wheels slip on a hard reverse with little grip, and spin faster than the robot moves', () => {
    const slick = calibrate({ ...placeholders, grip: 0.3, timeToFull: 0.7 }).constants;
    const step = stepDrive(slick, { ...AT_REST, forward: 55 }, FULL_BATTERY, [-1, -1, -1, -1]);
    expect(step.slipping).toEqual([true, true, true, true]);
    expect(step.wheelSpeeds[0]).toBeLessThan(0);
    expect(run([0.2, 0.2, 0.2, 0.2], 0.5).slipping).toEqual([false, false, false, false]);
  });

  test('comes to a full stop from any mix of motion', () => {
    expect(run([0, 0, 0, 0], 3, { forward: 40, strafe: -30, turn: 3 }).motion).toEqual({ forward: 0, strafe: 0, turn: 0 });
  });
});
