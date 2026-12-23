import { beforeAll, describe, expect, test } from 'vitest';
import { AutoDriver, MeasuredPose, NO_ERRORS, startOf } from '../src/auto/driver';
import { isSmooth, mirrored, PlanEditor } from '../src/auto/editor';
import { fromFile, Library, plainName, readPlan, toFile } from '../src/auto/library';
import { limitsOf, Timeline, toSteps, type AutoPlan, type PathPoint } from '../src/auto/plan';
import { goalsFrom, misses, randomErrors, runTrial, summarize, USUAL_ERRORS, type Outcome } from '../src/auto/trials';
import { calibrate } from '../src/drive/calibrate';
import type { Simulation } from '../src/drive/simulation';
import { startMatch } from '../src/match/lineup';
import { loadPhysics } from '../src/physics/world';
import { placeholderProfile, profileFrom } from '../src/robot/profile';
import { seededRandom } from '../src/robot/mechanisms';
import { ROBOTS } from '../src/season';
import { emptyAuto, exampleAuto, intakeAndShootAuto, planWarnings } from '../src/season/biobuzz.autos';
import { biobuzz, FIELD } from '../src/season/biobuzz';
import { newSimulation } from './support/world';

let sim: Simulation;
beforeAll(async () => {
  await loadPhysics();
  sim = newSimulation();
});

const p = (x: number, y: number, headingDegrees: number, more: Partial<PathPoint> = {}): PathPoint => ({ x, y, headingDegrees, before: null, after: null, power: 100, actions: [], ...more });
const planOf = (points: PathPoint[], name = 'Test'): AutoPlan => ({ id: 'test', name, alliance: 'red', points });
const example = (): AutoPlan => ({ id: 'example', alliance: 'red', ...exampleAuto('red') });
const timelineOf = (plan: AutoPlan) => new Timeline(plan, toSteps(plan, limitsOf(sim.you.values, sim.you.calibration)), sim.you.values);

/** Drives a plan and returns the largest distance from it, and how far from its end the robot stopped. */
function follow(plan: AutoPlan) {
  let driver: AutoDriver | null = null;
  const match = startMatch(sim, biobuzz, { you: { alliance: 'red', station: 1, start: startOf(plan), driver: { orders: (r, m) => (driver ??= new AutoDriver(plan, r)).orders(r, m) } }, partner: 'none', opponents: 'none', seed: 1 }, { automaticNectar: [], record: false });
  const line = timelineOf(plan);
  let worst = 0;
  while (!driver || (!(driver as AutoDriver).finished && match.time < 29)) {
    match.step();
    const want = line.poseAt(match.time);
    if (match.time < line.length) worst = Math.max(worst, Math.hypot(want.x - sim.you.pose.x, want.y - sim.you.pose.y));
  }
  const end = plan.points.at(-1)!;
  const { x, y, headingDegrees } = sim.you.pose;
  return { worst, end: Math.hypot(end.x - x, end.y - y), turn: Math.abs(((headingDegrees - end.headingDegrees + 540) % 360) - 180), time: match.time, planned: line.length };
}

describe('path following', () => {
  test.each<[string, PathPoint[]]>([
    ['a straight line', [p(-50, -45, 0), p(-10, -45, 0)]],
    ['a strafe', [p(-50, -45, 90), p(-10, -45, 90)]],
    ['a turn in place', [p(-45, -45, 0), p(-45, -45, 170)]],
    ['a sharp corner', [p(-50, -50, 0), p(-10, -50, 0), p(-10, -30, 0)]],
    ['a curve while turning', [p(-55, -50, 0, { after: [25, 0] }), p(-10, -35, 90, { before: [-25, 0] })]],
    ['a slow line', [p(-50, -45, 0), p(-26, -45, 0, { power: 30 })]],
  ])('%s stays within 3 inches of the plan and ends within 1', (_, points) => {
    const { worst, end, turn, time, planned } = follow(planOf(points));
    expect(worst).toBeLessThan(3);
    expect(end).toBeLessThan(1);
    expect(turn).toBeLessThan(2.5);
    expect(time - planned).toBeLessThan(0.7);
  });

  test('plans stay inside what the robot can do, for many different robots', () => {
    const random = seededRandom(5);
    const between = (a: number, b: number) => a + (b - a) * random();
    for (let i = 0; i < 40; i++) {
      const topSpeed = between(30, 90);
      const { values } = profileFrom({ topSpeed, strafeSpeed: topSpeed * between(0.6, 0.95), turnSpeed: between(120, 400), timeToFull: between(0.4, 1.4), stopDistance: between(6, 30) });
      const limits = limitsOf(values, calibrate(values));
      const drives = toSteps(planOf([p(-60, -50, 0), p(between(-40, 40), between(-50, -20), between(0, 360)), p(50, 50, between(0, 360), { before: [between(-30, 30), between(-30, 30)] })]), limits);
      for (const step of drives) {
        if (step.kind !== 'drive') continue;
        const { x, y, heading, time, speed, duration } = step.drive;
        expect(Number.isFinite(duration)).toBe(true);
        expect(speed[0]).toBe(0);
        expect(speed.at(-1)).toBe(0);
        for (let k = 1; k < x.length; k++) {
          const dt = time[k]! - time[k - 1]!;
          expect(dt).toBeGreaterThanOrEqual(0);
          if (dt < 1e-6) continue;
          expect(Math.hypot(x[k]! - x[k - 1]!, y[k]! - y[k - 1]!) / dt).toBeLessThan(topSpeed);
          expect(Math.abs(heading[k]! - heading[k - 1]!) / dt).toBeLessThan(limits.turnSpeed);
        }
      }
    }
  });

  test('the robot only stops where it has something to do', () => {
    const plan = planOf([p(-60, 0, 0), p(-40, -30, 0, { actions: [{ kind: 'intake', on: true }] }), p(-20, -50, 90, { actions: [{ kind: 'launch', count: 3 }, { kind: 'wait', seconds: 1 }] }), p(-50, 30, 90)]);
    const steps = toSteps(plan, limitsOf(sim.you.values, sim.you.calibration));
    expect(steps.map((s) => (s.kind === 'drive' ? `drive ${s.from}-${s.to}` : s.action.kind))).toEqual(['drive 0-2', 'launch', 'wait', 'drive 2-3']);
    expect(steps[0]).toMatchObject({ marks: [{ action: { kind: 'intake', on: true } }] });
  });

  test('without errors the robot knows where it is, and with slip it does not', () => {
    const start = { x: 0, y: 0, headingDegrees: 0 };
    const exact = new MeasuredPose(start, NO_ERRORS);
    const slipping = new MeasuredPose(start, { ...NO_ERRORS, slipForward: 0.05, headingDrift: 1 });
    for (let i = 0; i <= 400; i++) {
      const a = (i / 400) * Math.PI;
      const real = { x: 20 * Math.sin(a), y: 20 - 20 * Math.cos(a), headingDegrees: (a * 180) / Math.PI };
      exact.update(real, 0.01);
      slipping.update(real, 0.01);
    }
    expect(Math.hypot(exact.x, exact.y - 40)).toBeLessThan(0.01);
    expect(Math.hypot(slipping.x, slipping.y - 40)).toBeGreaterThan(1.5);
    expect(slipping.heading).toBeCloseTo(184, 0);
  });
});

describe('the example auto', () => {
  test('leaves, tips the hive and parks, the same way for both alliances', () => {
    const red = runTrial(sim, biobuzz, example(), 1, null);
    expect(red).toMatchObject({ leave: true, tips: 1, parked: true, fouls: 0, finished: true, points: 28 });
    const blue = runTrial(sim, biobuzz, mirrored(example()), 1, null);
    expect({ ...blue, end: 0 }).toEqual({ ...red, end: 0 });
    expect(blue.end.x).toBeCloseTo(-red.end.x, 3);
  });

  test('has no warnings', () => {
    for (const plan of [example(), mirrored(example())]) expect(planWarnings(plan, timelineOf(plan), sim.you.values)).toEqual([]);
  });

  test('"Intake and shoot" picks up from two flowers, tips the hive twice and parks', () => {
    const plan: AutoPlan = { id: 'shoot', alliance: 'red', ...intakeAndShootAuto('red') };
    expect(planWarnings(plan, timelineOf(plan), sim.you.values)).toEqual([]);
    for (const each of [plan, mirrored(plan)]) {
      expect(runTrial(sim, biobuzz, each, 1, null)).toMatchObject({ leave: true, tips: 2, parked: true, fouls: 0, finished: true, points: 48 });
    }
  });

  test('the ready-made robots tip and park too, and shoot from where their launcher scores', () => {
    for (const robot of ROBOTS) {
      const own = newSimulation();
      own.setProfile(profileFrom({}, robot));
      for (const [make, tips, points] of [[exampleAuto, 1, 28], [intakeAndShootAuto, 2, 48]] as const) {
        const plan: AutoPlan = { id: robot.id, alliance: 'red', ...make('red', own.you.values) };
        const { values, calibration } = own.you;
        expect(planWarnings(plan, new Timeline(plan, toSteps(plan, limitsOf(values, calibration)), values), values)).toEqual([]);
        expect(runTrial(own, biobuzz, plan, 1, null)).toMatchObject({ tips, parked: true, fouls: 0, points });
      }
    }
  });

  test('an auto moves to where another launcher scores from', () => {
    const own = newSimulation();
    own.setProfile(profileFrom({ launchSpeed: 230, launchAngle: 60 }));
    const plan: AutoPlan = { id: 'moved', alliance: 'red', ...exampleAuto('red', own.you.values) };
    expect(plan.points[1]!.y).not.toBe(-52);
    expect(runTrial(own, biobuzz, plan, 1, null)).toMatchObject({ tips: 1, parked: true });
  });

  test('the same seed gives the same run, and another seed a different one', () => {
    const run = (seed: number) => runTrial(sim, biobuzz, example(), seed, USUAL_ERRORS).end;
    const first = run(3);
    expect(Math.hypot(run(4).x - first.x, run(4).y - first.y)).toBeGreaterThan(0.05);
    // Not to the last digit, because the physics remembers a little of the run before.
    expect(run(3).x).toBeCloseTo(first.x, 1);
    expect(run(3).y).toBeCloseTo(first.y, 1);
  });
});

describe('success rate', () => {
  const outcome = (more: Partial<Outcome>): Outcome => ({ leave: true, tips: 1, parked: true, fouls: 0, points: 28, end: { x: 0, y: 0, headingDegrees: 0 }, finished: true, ...more });
  test('counts runs that reached every goal and says what the others missed', () => {
    const goals = goalsFrom(outcome({}));
    expect(misses(outcome({}), goals)).toEqual([]);
    const summary = summarize([outcome({}), outcome({ tips: 2 }), outcome({ parked: false, points: 23 }), outcome({ parked: false, tips: 0, points: 3 })], goals);
    expect(summary).toMatchObject({ runs: 4, worked: 2, averagePoints: 20.5 });
    expect(summary.reasons).toEqual([{ reason: 'Did not park', count: 2 }, { reason: 'Did not tip the hive', count: 1 }]);
  });
  test('random errors are about as big as they are set to', () => {
    const list = Array.from({ length: 2000 }, (_, i) => randomErrors(i, USUAL_ERRORS));
    const spread = (pick: (e: (typeof list)[number]) => number) => Math.sqrt(list.reduce((s, e) => s + pick(e) ** 2, 0) / list.length);
    expect(spread((e) => e.startX)).toBeCloseTo(0.5, 1);
    expect(spread((e) => e.slipForward)).toBeCloseTo(0.02, 2);
    for (const { charge } of list) { expect(charge).toBeGreaterThanOrEqual(0.4); expect(charge).toBeLessThanOrEqual(1); }
  });
});

describe('editing', () => {
  const edit = () => new PlanEditor(planOf([p(-60, 0, 0), p(-20, -40, 90), p(-50, 30, 90)]), () => {}, FIELD.insideHalf);
  test('adds, moves and removes points, and undoes each step', () => {
    const e = edit();
    e.select(1);
    e.add(-10.04, 20);
    expect(e.selected).toBe(2);
    expect(e.plan.points[2]).toMatchObject({ x: -10, y: 20, headingDegrees: 90 });
    for (const x of [1, 2, 3]) e.move(2, x, 20, 'move');
    e.endDrag();
    e.remove(3);
    e.undo();
    e.undo();
    expect(e.plan.points[2]!.x).toBe(-10); // The whole drag was one step.
    e.undo();
    expect(e.plan.points).toHaveLength(3);
    e.redo();
    expect(e.plan.points).toHaveLength(4);
    e.undo();
    expect(e.canUndo).toBe(false);
  });
  test('the start stays, and points stay on the field', () => {
    const e = edit();
    e.remove(0);
    expect(e.plan.points).toHaveLength(3);
    e.move(1, 500, -500);
    expect(e.point).toBeDefined();
    expect(Math.max(Math.abs(e.plan.points[1]!.x), Math.abs(e.plan.points[1]!.y))).toBeLessThan(FIELD.insideHalf + 0.1);
  });
  test('a smooth point keeps both handles in line when one is dragged', () => {
    const e = edit();
    e.smooth(1);
    expect(isSmooth(e.plan.points[1]!)).toBe(true);
    e.bend(1, 'after', [0, 20]);
    const { before } = e.plan.points[1]!;
    expect(before![0]).toBeCloseTo(0);
    expect(before![1]).toBeLessThan(0);
    e.straighten(1);
    expect(e.plan.points[1]).toMatchObject({ before: null, after: null });
  });
  test('mirroring twice gives the same plan back', () => {
    expect(mirrored(mirrored(example()))).toEqual(example());
    expect(mirrored(example())).toMatchObject({ alliance: 'blue', points: [{ x: FIELD.insideHalf - 9, y: 0, headingDegrees: 180 }, {}, {}] });
  });
});

describe('warnings', () => {
  const warn = (points: PathPoint[]) => planWarnings(planOf(points), timelineOf(planOf(points)), sim.you.values).join(' ');
  const start = emptyAuto('red')[0]!;
  test('point out rule problems and crashes', () => {
    expect(warn([start])).toBe('');
    expect(warn([p(-50, 0, 0)])).toMatch(/touch the wall/);
    expect(warn([{ ...start, y: 30 }])).toMatch(/loading zone/);
    expect(warn([start, p(0, 0, 0)])).toMatch(/hive frame/);
    expect(warn([start, p(-40, -50, 0), p(40, -50, 0)])).toMatch(/point 2 the robot crosses.*G402/);
    expect(warn([start, p(-65, -50, 45)])).toMatch(/hit the wall/);
    expect(warn([start, { ...start, x: -50, actions: [{ kind: 'wait', seconds: 30 }] }])).toMatch(/auto is 30/);
    expect(warn([{ ...start, actions: [{ kind: 'launch', count: 6 }] }])).toMatch(/launches 6 balls/);
  });
});

describe('files', () => {
  test('a saved auto opens the same', () => {
    const result = fromFile(toFile(example(), biobuzz.name), biobuzz.name);
    expect(result).toMatchObject({ warning: null, plan: { name: 'Tip and park', alliance: 'red', points: example().points } });
    expect(fromFile(toFile(example(), 'Old game'), biobuzz.name)).toMatchObject({ warning: expect.stringMatching(/different season/) });
  });
  test('damaged or foreign files are turned away', () => {
    for (const text of ['', '{}', '[]', 'null', '{"kind":"ftc-simulator-auto","version":2}', '{"kind":"ftc-simulator-auto","version":1,"plan":{"alliance":"red","points":[]}}']) {
      expect(fromFile(text, 'x')).toHaveProperty('problem');
    }
    const broken = (change: (point: Record<string, unknown>) => void) => {
      const plan = JSON.parse(JSON.stringify(example()));
      change(plan.points[1]);
      return readPlan(plan);
    };
    expect(broken(() => {})).not.toBe(null);
    expect(broken((q) => { q.x = 1e9; })).toBe(null);
    expect(broken((q) => { q.headingDegrees = null; })).toBe(null);
    expect(broken((q) => { q.actions = [{ kind: 'explode' }]; })).toBe(null);
    expect(broken((q) => { q.actions = [{ kind: 'wait', seconds: '1' }]; })).toBe(null);
    expect(broken((q) => { q.before = [1]; })).toBe(null);
  });
  test('the library survives a reload, a full disk and nonsense', () => {
    const memory = new Map<string, string>();
    const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };
    const library = new Library('autos', storage);
    library.save(example());
    expect(library.freeName('Tip and park')).toBe('Tip and park 2');
    expect(new Library('autos', storage).plans).toEqual([example()]);
    memory.set('autos', '{not json');
    expect(new Library('autos', storage).plans).toEqual([]);
    expect(new Library('autos', { getItem: () => null, setItem: () => { throw new Error('full'); } }).save(example())).toBe(false);
    expect(new Library('autos', null).save(example())).toBe(false);
  });
  test('names become safe for files and Java', () => {
    expect(plainName('Tip and park')).toBe('TipAndPark');
    expect(plainName('  ../../é"; drop  ')).toBe('EDrop');
    expect(plainName('💥')).toBe('Auto');
  });
});

test('the placeholder robot is what the example was made for', () => {
  expect(placeholderProfile().values.length).toBe(18);
});
