import { beforeAll, describe, expect, test } from 'vitest';
import { NO_INPUT, type DriverInput } from '../src/drive/controls';
import { Simulation } from '../src/drive/simulation';
import { buildField } from '../src/field/buildField';
import { loadPhysics } from '../src/physics/world';
import { seededRandom } from '../src/robot/mechanisms';
import { STARTERBOT } from '../src/season';
import { placeholderProfile, problemWith, profileFrom, ruleWarnings, withValue, type RobotKey } from '../src/robot/profile';
import { biobuzz, flowerCenter, FLOWERS, GUESSES } from '../src/season/biobuzz';
import { isParked } from '../src/season/biobuzz.referee';
import type { Vec3 } from '../src/season/types';

beforeAll(loadPhysics);
const field = buildField(biobuzz);
function make(settings: Partial<Record<RobotKey, number>> = {}) {
  let profile = placeholderProfile();
  for (const [key, value] of Object.entries(settings)) profile = withValue(profile, key as RobotKey, value);
  return new Simulation(biobuzz, field, profile);
}
const run = (sim: Simulation, seconds: number, input: Partial<DriverInput> = {}) => {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) sim.advance(0.05, { ...NO_INPUT, ...input });
};
/** Different pollen each time, from the gardens and loading zones. */
const loose = (sim: Simulation, n = 0) => {
  const found = sim.world.balls.all.filter((b) => b.kind === 'pollen' && b.state === 'free' && !b.id.startsWith('flower-'))[n];
  if (!found) throw new Error(`There is no loose pollen number ${n}`);
  return found;
};
/** Facing the audience flower with the front touching it. */
const atFlower = (off = 0) => {
  const [x, y] = flowerCenter(FLOWERS[1].turns);
  return { x: x + off, y: y + 2.45 + 9, headingDegrees: -90 };
};

describe('intake', () => {
  test('the robot starts with 4 pollen, and picks up nothing while it is full', () => {
    const sim = make();
    expect(sim.mechanisms.held.map((b) => b.kind)).toEqual(['pollen', 'pollen', 'pollen', 'pollen']);
    sim.world.setPose({ x: 0, y: -50, headingDegrees: 0 });
    sim.world.balls.put(loose(sim), [10.5, -50, 1.5]);
    run(sim, 0.5, { intake: true });
    expect(sim.mechanisms.held).toHaveLength(4);
  });

  test.each([['front', 0, [11, 0]], ['back', 1, [-11, 0]], ['left', 2, [0, 11]], ['right', 3, [0, -11]]] as const)(
    'picks up from the %s only', (_, intakeSide, [dx, dy]) => {
      const sim = make({ intakeSide, intakeTime: 0.1 });
      sim.mechanisms.load([]);
      sim.world.setPose({ x: 0, y: -45, headingDegrees: 0 });
      sim.world.balls.put(loose(sim), [dx, -45 + dy, 1.42]);
      const other = loose(sim, 1);
      sim.world.balls.put(other, [-dx, -45 - dy, 1.42]);
      run(sim, 0.4);
      expect(sim.mechanisms.held).toHaveLength(0);
      run(sim, 0.4, { intake: true });
      expect(sim.mechanisms.held).toHaveLength(1);
      expect(sim.mechanisms.held).not.toContain(other);
    });

  test('takes one ball per intake time', () => {
    const sim = make({ intakeTime: 0.5 });
    sim.mechanisms.load([]);
    sim.world.setPose({ x: 0, y: -45, headingDegrees: 0 });
    [-49, -45, -41].forEach((y, n) => sim.world.balls.put(loose(sim, n), [11, y, 1.42]));
    run(sim, 0.3, { intake: true });
    expect(sim.mechanisms.held).toHaveLength(1);
    run(sim, 0.5, { intake: true });
    expect(sim.mechanisms.held).toHaveLength(2);
  });

  test("leaves the opponent's nectar (G408) and takes its own", () => {
    for (const [kind, count] of [['nectar-blue', 0], ['nectar-red', 1]] as const) {
      const sim = make();
      sim.mechanisms.load([]);
      sim.world.setPose({ x: 0, y: -45, headingDegrees: 0 });
      sim.world.balls.put(sim.world.balls.all.find((b) => b.kind === kind)!, [11.3, -45, 1.85]);
      run(sim, 0.3, { intake: true });
      expect(sim.mechanisms.held, kind).toHaveLength(count);
    }
  });

  test('empties a flower from the bottom, and leaves nectar in it (G418)', () => {
    const sim = make();
    const [x, y] = flowerCenter(FLOWERS[1].turns);
    run(sim, 1);
    sim.mechanisms.load([]);
    const nectar = sim.world.balls.all.find((b) => b.kind === 'nectar-red' && b.state === 'waiting')!;
    sim.world.balls.put(nectar, [x + 0.1, y, 25]);
    run(sim, 1);
    sim.world.setPose(atFlower());
    run(sim, 4, { intake: true });
    expect(sim.mechanisms.held.map((b) => b.kind)).toEqual(['pollen', 'pollen', 'pollen', 'pollen']);
    expect(nectar.state).toBe('free');
    expect(Math.hypot(nectar.position[0] - x, nectar.position[1] - y)).toBeLessThan(1);
  });
});

describe('launcher', () => {
  const inFront = { x: -12.75, y: -52, headingDegrees: 90 };

  test('three pollen from the front of the hive tip it', () => {
    const sim = make();
    sim.world.setPose(inFront);
    expect(sim.mechanisms.preview(inFront, [0, 0])!.onTarget).toBe(true);
    run(sim, 1.1, { launch: true });
    expect(sim.mechanisms.held).toHaveLength(1);
    run(sim, 2 + GUESSES.tipSeconds);
    expect(sim.game.hives.red.tips).toBe(1);
    expect(sim.game.score(sim.onField).red.lines.find((l) => l.id === 'tips')!.points).toBe(20);
    // The other cell is up now, so the same spot no longer lines up.
    expect(sim.mechanisms.preview(inFront, [0, 0])!.onTarget).toBe(false);
  });

  test.each([
    ['in front', -13, -52, 90, true],
    ['from the side', -51, -38, 30, true],
    ['from the side but closer, where it clips the rim', -45.4, -33.7, 30, false],
  ])('the arc is right about a shot %s', (_, x, y, headingDegrees, lands) => {
    const sim = new Simulation(biobuzz, field, profileFrom({ launchSpread: 0 }, STARTERBOT));
    sim.world.setPose({ x, y, headingDegrees });
    expect(sim.mechanisms.preview({ x, y, headingDegrees }, [0, 0])!.onTarget).toBe(lands);
    run(sim, 0.05, { launch: true });
    run(sim, 2);
    expect(sim.game.record([]).red.cellBalls).toBe(lands ? 4 : 3);
  });

  test('shots come out at the set pace, and moving the robot moves the shot', () => {
    const sim = make({ launchTime: 0.5, launchSpread: 0 });
    sim.world.setPose({ x: 30, y: -20, headingDegrees: 0 });
    run(sim, 0.4, { launch: true });
    expect(sim.mechanisms.held).toHaveLength(3);
    run(sim, 0.5, { launch: true });
    expect(sim.mechanisms.held).toHaveLength(2);
    const at = (v: [number, number]) => sim.mechanisms.preview({ x: 0, y: 0, headingDegrees: 0 }, v)!.path.at(-1)!;
    expect(at([40, 0])[0]).toBeGreaterThan(at([0, 0])[0] + 25);
  });

  test('a turret aims at the raised cell from any heading', () => {
    const pose = { x: -30, y: -50, headingDegrees: 200 };
    expect(make().mechanisms.preview(pose, [0, 0])!.onTarget).toBe(false);
    expect(make({ turret: 1 }).mechanisms.preview(pose, [0, 0])!.onTarget).toBe(true);
  });

  test('scatter spreads shots about as much as the setting says', () => {
    const sim = make({ launchSpread: 3, launchTime: 0.05 });
    const angles: number[] = [];
    const ball = loose(sim);
    for (let k = 0; k < 40; k++) {
      sim.world.setPose({ x: 30, y: 0, headingDegrees: 0 });
      sim.mechanisms.load([ball]);
      sim.advance(0.02, { ...NO_INPUT, launch: true });
      expect(ball.state).toBe('free');
      const from: Vec3 = ball.position;
      sim.advance(0.05, NO_INPUT);
      angles.push((Math.atan2(ball.position[1] - from[1], ball.position[0] - from[0]) * 180) / Math.PI);
    }
    const spread = Math.sqrt(angles.reduce((s, a) => s + a * a, 0) / angles.length);
    expect(spread).toBeGreaterThan(1.8);
    expect(spread).toBeLessThan(4.2);
  });

  test('the same driving gives the same shots', () => {
    const ends = [1, 2].map(() => {
      const sim = make();
      sim.world.setPose(inFront);
      run(sim, 2, { launch: true });
      return sim.world.balls.all.map((b) => b.position);
    });
    expect(ends[0]).toEqual(ends[1]);
  });
});

describe('flower placer', () => {
  test('places when lined up, says why when it cannot, and the flower gets an owner', () => {
    const sim = make();
    run(sim, 1);
    const nectar = sim.world.balls.all.find((b) => b.kind === 'nectar-red' && b.state === 'waiting')!;
    sim.mechanisms.load([sim.mechanisms.held[0]!, nectar]);
    expect(sim.place('pollen')).toBe('Not lined up with a flower.');
    sim.world.setPose(atFlower(1));
    expect(sim.place('nectar')).toBeNull();
    run(sim, 1.5);
    expect(sim.place('nectar')).toBe('No nectar on board.');
    const lines = sim.game.score(sim.onField).red.lines;
    expect(lines.find((l) => l.id === 'flowers')!.points).toBe(8);
    expect(lines.find((l) => l.id === 'bottomNectar')!.points).toBe(5);
  });

  test('does not line up from too far to the side or too low', () => {
    expect(make().mechanisms.placeTarget(atFlower(2))).toBeNull();
    expect(make({ placeHeight: 20 }).mechanisms.placeTarget(atFlower())).toBeNull();
    expect(make().mechanisms.placeTarget(atFlower())).not.toBeNull();
  });
});

test('nectar comes in through the loading zone, clear of a robot parked there', () => {
  const sim = make();
  const pose = { x: -60, y: 35, headingDegrees: 0 };
  sim.world.setPose(pose);
  expect(isParked(pose, { length: 18, width: 18 }, 'red')).toBe(true);
  const [ball] = sim.game.waiting('red');
  const problem = sim.enterNectar();
  if (problem) expect(problem).toBe('No room in your loading zone.');
  else expect(Math.max(Math.abs(ball!.position[0] + 60), Math.abs(ball!.position[1] - 35))).toBeGreaterThan(9 + 1.8);
  sim.world.setPose({ x: 0, y: -45, headingDegrees: 0 });
  expect(sim.enterNectar()).toBeNull();
});

test('a minute of wild driving loses no balls and leaves none in the air', () => {
  const sim = make();
  const random = seededRandom(7);
  for (let i = 0; i < 60; i++) {
    const wild = () => random() * 2 - 1;
    run(sim, 1, { forward: wild(), strafe: wild(), turn: wild() * 0.6, intake: random() < 0.7, launch: random() < 0.3 });
    if (i % 15 === 5) sim.enterNectar();
  }
  run(sim, 15);
  const { all } = sim.world.balls;
  expect(all).toHaveLength(56);
  expect(all.filter((b) => b.state === 'held')).toHaveLength(sim.mechanisms.held.length);
  expect(sim.mechanisms.held.length).toBeLessThanOrEqual(4);
  const half = biobuzz.field.outsideHalf;
  for (const b of all.filter((b) => b.state === 'free')) {
    expect(b.position.every(Number.isFinite), b.id).toBe(true);
    expect(Math.max(Math.abs(b.position[0]), Math.abs(b.position[1])), b.id).toBeLessThan(half);
    expect(b.position[2], b.id).toBeGreaterThan(b.radius - 0.3);
  }
  expect(sim.game.settled).toBe(true);
});

test('a robot without a flower placer cannot place, and is not warned about its height', () => {
  const values = withValue(withValue(placeholderProfile(), 'placer', 0), 'placeHeight', 10).values;
  expect(ruleWarnings(values, biobuzz)).toEqual([]);
  const sim = make({ placer: 0 });
  expect(sim.place('pollen')).toBe('This robot has no flower placer.');
});

test('balls leave from the launch point, ahead of the middle', () => {
  const path = (launchForward: number) => {
    const sim = make({ launchForward });
    return sim.mechanisms.preview({ x: -30, y: 0, headingDegrees: 90 }, [0, 0])!.path[0]!;
  };
  expect(path(0)).toEqual([-30, 0, 14]);
  expect(path(5)[0]).toBeCloseTo(-30);
  expect(path(5)[1]).toBeCloseTo(5);
});

test('settings that break a rule or cannot work are pointed out', () => {
  const warn = (key: RobotKey, value: number) => ruleWarnings(withValue(placeholderProfile(), key, value).values, biobuzz).join(' ');
  expect(ruleWarnings(placeholderProfile().values, biobuzz)).toEqual([]);
  expect(warn('capacity', 5)).toContain('G407');
  expect(warn('placeHeight', 30)).toContain('R105');
  expect(warn('placeHeight', 21)).toContain('21.5');
  expect(problemWith('capacity', 2.5, placeholderProfile())).toBe('Enter a whole number.');
  expect(make({ pollenWeight: 1, nectarWeight: 2 }).game.problems[0]).toContain('2.00');
});
