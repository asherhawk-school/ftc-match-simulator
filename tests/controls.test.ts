import { beforeAll, describe, expect, test, vi } from 'vitest';
import { turnBetween } from '../src/drive/angles';
import { calibrate, testDrive } from '../src/drive/calibrate';
import { Controls, NO_INPUT, readKeys, readPad, stick, type PadLike } from '../src/drive/controls';
import { Simulation } from '../src/drive/simulation';
import { buildField } from '../src/field/buildField';
import { loadPhysics } from '../src/physics/world';
import { loadProfile, placeholderProfile, problemWith, ruleWarnings, saveProfile, sourceOf, stillPlaceholders, withBase, withPlaceholder, withValue, type RobotKey } from '../src/robot/profile';
import { ROBOTS } from '../src/season';
import { biobuzz } from '../src/season/biobuzz';

function pad(axes: number[], pressed: number[] = [], mapping = 'standard'): PadLike {
  return { id: 'Test pad', connected: true, mapping, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) };
}
const none = NO_INPUT;

describe('gamepad', () => {
  test('left stick drives, right stick turns, a bumper slows', () => {
    expect(readPad(pad([0, -1, 0, 0]))).toEqual({ ...none, forward: 1 });
    expect(readPad(pad([1, 0, 0, 0]))).toEqual({ ...none, strafe: 1 });
    expect(readPad(pad([0, 0, 1, 0]))).toEqual({ ...none, turn: 1 });
    expect(readPad(pad([0, 0, 0, 0], [5]))).toEqual({ ...none, slow: true });
  });

  test('triggers run the intake and the launcher', () => {
    expect(readPad(pad([0, 0, 0, 0], [6]))).toEqual({ ...none, intake: true });
    expect(readPad(pad([0, 0, 0, 0], [7]))).toEqual({ ...none, launch: true });
  });

  test('a resting stick does nothing, and movement starts smoothly', () => {
    expect(stick(0.05)).toBe(0);
    expect(stick(-0.08)).toBe(0);
    expect(stick(0.1)).toBeLessThan(0.03);
    expect(stick(-1)).toBe(-1);
    expect(stick(undefined)).toBe(0);
  });
});

describe('controls', () => {
  const key = (code: string, extra: object = {}) => Object.assign(new Event('keydown', { cancelable: true }), { code, repeat: false, ...extra });
  function setup(pads: PadLike[] = []) {
    const actions = { reset: vi.fn(), switchMode: vi.fn(), place: vi.fn(), enterNectar: vi.fn() };
    const target = new EventTarget() as unknown as Window;
    return { actions, target, pads, controls: new Controls(actions, target, () => pads) };
  }

  test('keys hold until released, and losing the window lets go of them all', () => {
    const { target, controls } = setup();
    target.dispatchEvent(key('KeyW'));
    target.dispatchEvent(key('ShiftLeft'));
    expect(controls.read()).toEqual({ ...none, forward: 1, slow: true });
    target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
    expect(controls.read().forward).toBe(0);
    target.dispatchEvent(key('KeyD'));
    target.dispatchEvent(new Event('blur'));
    expect(controls.read()).toEqual(none);
  });

  test('opposite keys cancel', () => {
    expect(readKeys(new Set(['KeyA', 'KeyD'])).strafe).toBe(0);
  });

  test('browser shortcuts do not drive or reset the robot', () => {
    const { target, controls, actions } = setup();
    target.dispatchEvent(key('KeyR', { metaKey: true }));
    target.dispatchEvent(key('KeyS', { ctrlKey: true }));
    expect(actions.reset).not.toHaveBeenCalled();
    expect(controls.read()).toEqual(none);
  });

  test('a held button only counts once', () => {
    const { controls, actions, pads } = setup([pad([0, 0, 0, 0])]);
    controls.read();
    pads[0] = pad([0, 0, 0, 0], [9]);
    controls.read();
    controls.read();
    expect(actions.reset).toHaveBeenCalledTimes(1);
    pads[0] = pad([0, 0, 0, 0], [8]);
    controls.read();
    expect(actions.switchMode).toHaveBeenCalledTimes(1);
  });

  test('Space launches while held, and I switches the intake on and off', () => {
    const { target, controls } = setup();
    target.dispatchEvent(key('Space'));
    target.dispatchEvent(key('KeyI'));
    expect(controls.read()).toEqual({ ...none, launch: true, intake: true });
    target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'Space' }));
    target.dispatchEvent(key('KeyI', { repeat: true }));
    expect(controls.read()).toEqual({ ...none, intake: true });
    target.dispatchEvent(key('KeyI'));
    expect(controls.read()).toEqual(none);
  });

  test('placing and entering nectar happen once per press, from keys and buttons', () => {
    const { target, controls, actions, pads } = setup([pad([0, 0, 0, 0])]);
    for (const code of ['KeyO', 'KeyP', 'KeyN']) target.dispatchEvent(key(code));
    controls.read();
    pads[0] = pad([0, 0, 0, 0], [0, 1, 2, 3]);
    controls.read();
    controls.read();
    expect(actions.place.mock.calls).toEqual([['pollen', 0], ['nectar', 0], ['pollen', 0], ['nectar', 0]]);
    expect(actions.enterNectar).toHaveBeenCalledTimes(2);
    expect(controls.intakeOn).toBe(true);
  });

  test('says when a gamepad has a layout the browser does not know', () => {
    const { controls } = setup([pad([0, 0, 0, 0], [], '')]);
    controls.read();
    expect(controls.padName).toBe('Test pad');
    expect(controls.padIsUnusual).toBe(true);
  });
});

describe('simulation', () => {
  beforeAll(loadPhysics);
  const field = buildField(biobuzz);
  const forward = { ...none, forward: 1 };

  test('field-relative forward goes away from that driver, even with the robot turned', () => {
    for (const alliance of ['red', 'blue'] as const) {
      const sim = new Simulation(biobuzz, field, placeholderProfile());
      sim.setAlliance(alliance);
      sim.fieldRelative = true;
      const away = alliance === 'red' ? 1 : -1;
      sim.world.setPose({ x: -away * 45, y: -45, headingDegrees: 130 });
      for (let i = 0; i < 30; i++) sim.advance(1 / 60, forward);
      expect((sim.world.pose.x + away * 45) * away).toBeGreaterThan(8);
      expect(Math.abs(sim.world.pose.y + 45)).toBeLessThan(3);
    }
  });

  test('slow mode drives slower', () => {
    const sim = new Simulation(biobuzz, field, placeholderProfile());
    sim.world.setPose({ x: -55, y: -45, headingDegrees: 0 });
    for (let i = 0; i < 90; i++) sim.advance(1 / 60, { ...forward, slow: true });
    const speed = sim.world.motion.forward / 55;
    expect(speed).toBeGreaterThan(0.3);
    expect(speed).toBeLessThan(0.42);
  });

  test('the screen speed does not change where the robot goes', () => {
    const ends = [30, 60, 144].map((fps) => {
      const sim = new Simulation(biobuzz, field, placeholderProfile());
      sim.world.setPose({ x: -50, y: -45, headingDegrees: 0 });
      for (let i = 0; i < fps; i++) sim.advance(1 / fps, forward);
      return sim.shownPose.x;
    });
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(0.6);
  });

  test('reset puts the robot back with a full battery', () => {
    const sim = new Simulation(biobuzz, field, placeholderProfile());
    for (let i = 0; i < 60; i++) sim.advance(1 / 60, { ...forward, turn: 0.5 });
    sim.reset();
    expect(sim.shownPose.headingDegrees).toBeCloseTo(0);
    expect(sim.shownPose.x).toBeCloseTo(-(biobuzz.field.insideHalf - 9), 2);
    expect(sim.world.battery.charge).toBe(1);
  });

  test('changing the robot changes how it drives', () => {
    const sim = new Simulation(biobuzz, field, placeholderProfile());
    sim.setProfile(withValue(withValue(placeholderProfile(), 'strafeSpeed', 15), 'topSpeed', 20));
    sim.world.setPose({ x: -50, y: -45, headingDegrees: 0 });
    for (let i = 0; i < 180; i++) sim.advance(1 / 60, forward);
    expect(sim.world.motion.forward).toBeGreaterThan(19);
    expect(sim.world.motion.forward).toBeLessThan(20.5);
  });
});

test('turns take the short way around', () => {
  expect(turnBetween(350, 10)).toBe(20);
  expect(turnBetween(10, 350)).toBe(-20);
  expect(turnBetween(1000, -10)).toBe(70);
  expect(turnBetween(-1000, 10)).toBe(-70);
});

describe('robot numbers', () => {
  test('start as placeholders and are marked measured one at a time', () => {
    const start = placeholderProfile();
    expect(stillPlaceholders(start)).toHaveLength(6);
    const one = withValue(start, 'topSpeed', 60);
    expect(stillPlaceholders(one).map((f) => f.key)).not.toContain('topSpeed');
    expect(withPlaceholder(one, 'topSpeed')).toEqual(start);
  });

  test('placeholders never block a real measurement', () => {
    const start = placeholderProfile();
    expect(problemWith('topSpeed', 30, start)).toBeNull();
    expect(withValue(start, 'topSpeed', 30).values.strafeSpeed).toBe(23);
    expect(problemWith('strafeSpeed', 90, start)).toBeNull();
    expect(withValue(start, 'strafeSpeed', 90).values.topSpeed).toBeGreaterThan(90);
    for (const topSpeed of [10, 33, 150]) {
      const { values } = withValue(start, 'topSpeed', topSpeed);
      expect(values.strafeSpeed).toBeLessThanOrEqual(topSpeed);
      expect(calibrate(values).notes).toEqual(topSpeed === 150 ? [expect.stringMatching(/grip/)] : []);
    }
  });

  test('survive saving and loading', () => {
    const profile = withValue(withValue(placeholderProfile(), 'topSpeed', 70), 'strafeSpeed', 60);
    expect(loadProfile(saveProfile(profile))).toEqual(profile);
  });

  test('damaged or impossible saved data goes back to placeholders', () => {
    const start = placeholderProfile();
    for (const text of [null, '', 'nope', 'null', '[]', '{"entered":7}', '{"entered":{"topSpeed":"fast","weight":-4,"grip":null}}']) {
      expect(loadProfile(text)).toEqual(start);
    }
    expect(loadProfile('{"entered":{"topSpeed":30,"strafeSpeed":40}}').entered).toEqual({ topSpeed: 30 });
  });

  test('starting from the StarterBot keeps your numbers, and nothing of it counts as measured', () => {
    const star = withBase(withValue(placeholderProfile(), 'topSpeed', 70), 'starterbot');
    expect(star.values).toMatchObject({ topSpeed: 70, launchTime: 0.7, capacity: 4, placer: 0 });
    expect(stillPlaceholders(star)).toHaveLength(5);
    expect(sourceOf(star, 'topSpeed')).toBe(null);
    expect(sourceOf(star, 'launchTime')?.tag).toBe('Team data');
    expect(sourceOf(star, 'weight')?.tag).toBe('Estimate');
    expect(withPlaceholder(star, 'topSpeed').values.topSpeed).toBe(60.6);
    expect(loadProfile(saveProfile(star))).toEqual(star);
    expect(withBase(star, '').base).toBe(null);
    expect(loadProfile('{"base":"no such robot","entered":{}}')).toEqual(placeholderProfile());
  });

  test('every number of a ready-made robot is allowed, and it breaks no rule', () => {
    for (const robot of ROBOTS) {
      const { values } = withBase(placeholderProfile(), robot.id);
      for (const [key, number] of Object.entries(robot.numbers)) {
        expect(problemWith(key as RobotKey, number.value, placeholderProfile()), key).toBe(null);
        expect(number.from, key).not.toBe('');
      }
      expect(ruleWarnings(values, biobuzz)).toEqual([]);
      const { constants, notes } = calibrate(values);
      expect(notes).toEqual([]);
      const driven = testDrive(constants);
      for (const key of ['topSpeed', 'strafeSpeed', 'turnSpeed', 'timeToFull', 'stopDistance'] as const) {
        expect(Math.abs(driven[key] / values[key] - 1), key).toBeLessThan(0.05);
      }
    }
  });

  test('impossible numbers are refused, and rule limits are pointed out', () => {
    const start = placeholderProfile();
    const { values } = start;
    expect(problemWith('topSpeed', Number.NaN, start)).toMatch(/number/);
    expect(problemWith('stopDistance', 0, start)).toMatch(/from 1 to 150/);
    expect(problemWith('strafeSpeed', 60, withValue(start, 'topSpeed', 50))).toMatch(/faster than forward/);
    expect(problemWith('topSpeed', 30, withValue(start, 'strafeSpeed', 40))).toMatch(/slower than sideways/);
    expect(ruleWarnings(values, biobuzz)).toEqual([]);
    expect(ruleWarnings({ ...values, width: 18.5 }, biobuzz)).toEqual(['Width is over the 18 in starting limit (R102).']);
  });
});
