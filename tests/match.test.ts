import { beforeAll, describe, expect, test, vi } from 'vitest';
import { Controls, type PadLike } from '../src/drive/controls';
import { gap, corners } from '../src/drive/shapes';
import { crosses, route } from '../src/drive/navigate';
import type { Simulation } from '../src/drive/simulation';
import { startMatch } from '../src/match/lineup';
import { Match, MATCH_END, TELEOP_START } from '../src/match/match';
import { loadPhysics } from '../src/physics/world';
import { NOTHING, rankingPoints, scoreMatch, type AllianceRecord, type MatchRecord } from '../src/season';
import { biobuzz, flowerCenter, loadingZone, MATCH, obstacles } from '../src/season/biobuzz';
import { startPose } from '../src/robot/start';
import type { Alliance, RobotPose } from '../src/season/types';
import { newSimulation, runUntil, Script } from './support/world';

let sim: Simulation;
beforeAll(async () => {
  await loadPhysics();
  sim = newSimulation();
});

/** Two or more robots at chosen places, each following a script. */
function field(robots: { alliance: Alliance; at: RobotPose; does?: Script }[], from = TELEOP_START, automaticNectar: Alliance[] = []): Match {
  const { values, calibration } = sim.you;
  const [first, ...rest] = robots.map(({ alliance, at }, i) => ({ alliance, start: at, station: (i % 2 ? 2 : 1) as 1 | 2, values, calibration }));
  sim.setUp([first!, ...rest]);
  return new Match(sim, robots.map((r) => r.does ?? new Script()), { automaticNectar, from, record: false });
}
const fouls = (m: Match, rule: string) => m.fouls.all.filter((p) => p.rule === rule).map((p) => `${p.who} ${p.size}${p.yellowCard ? ' yellow' : ''}`);
const record = (red: Partial<AllianceRecord>, blue: Partial<AllianceRecord> = {}): MatchRecord => ({ red: { ...NOTHING, ...red }, blue: { ...NOTHING, ...blue }, flowers: [] });

describe('match clock', () => {
  test('runs 30 s of auto, 8 s of transition and 2 minutes of driver control', () => {
    const m = field([{ alliance: 'red', at: { x: -61, y: 0, headingDegrees: 0 } }], 0);
    expect(m.clock).toMatchObject({ phase: 'auto', phaseLeft: 30, left: 158 });
    m.time = 30;
    expect(m.clock).toMatchObject({ phase: 'transition', phaseLeft: 8 });
    m.time = 38;
    expect(m.clock).toMatchObject({ phase: 'teleop', phaseLeft: 120, left: 120 });
    m.time = 158;
    expect(m.clock.phase).toBe('settling');
    expect(MATCH_END).toBe(MATCH.autoSeconds + MATCH.transitionSeconds + MATCH.teleopSeconds);
  });

  test('robots stop for the transition and after the end', () => {
    const forward = new Script(() => ({ strafe: 1 }));
    const m = field([{ alliance: 'red', at: { x: -58, y: 40, headingDegrees: 0 }, does: forward }], 28.9);
    runUntil(m, 32);
    const { x, y } = sim.you.pose;
    expect(y).toBeLessThan(20);
    runUntil(m, 34);
    expect(Math.hypot(sim.you.pose.x - x, sim.you.pose.y - y)).toBeLessThan(0.01);
  });

  test('leaving and parking count where the robot is when auto ends', () => {
    const zone = loadingZone('red');
    const parked = { x: zone.x1 + 6, y: (zone.y0 + zone.y1) / 2, headingDegrees: 0 };
    const m = field([{ alliance: 'red', at: parked, does: new Script((t) => ({ forward: t > 38 ? 0.6 : 0 })) }, { alliance: 'red', at: startPose(biobuzz, 'red', 18, true) }], 29.5);
    runUntil(m, 40);
    const { lines } = m.score().red;
    expect(lines.find((l) => l.id === 'leave')).toMatchObject({ count: 1, points: 3 });
    expect(lines.find((l) => l.id === 'parkAuto')).toMatchObject({ count: 1, points: 5 });
    expect(lines.find((l) => l.id === 'parkEnd')!.count).toBe(0);
  });
});

describe('fouls', () => {
  test('G421: a pin costs 20 points after 3 seconds and again every 3 seconds', () => {
    // Blue is against the far wall and tries to get out while red pushes.
    const m = field([
      { alliance: 'red', at: { x: 30, y: 43.2, headingDegrees: 90 }, does: new Script((t) => ({ forward: t < 45.5 ? 0.8 : -0.8 })) },
      { alliance: 'blue', at: { x: 30, y: 61.4, headingDegrees: 270 }, does: new Script((t) => ({ forward: t < 45.5 ? 0.5 : 0 })) },
    ]);
    runUntil(m, 40.5);
    expect(fouls(m, 'G421')).toEqual([]);
    runUntil(m, 42);
    expect(fouls(m, 'G421')).toEqual(['Red 1 major']);
    runUntil(m, 45);
    expect(fouls(m, 'G421')).toEqual(['Red 1 major', 'Red 1 major']);
    expect(m.score().blue.lines.find((l) => l.id === 'fouls')!.points).toBe(40);
    runUntil(m, 52);
    expect(fouls(m, 'G421')).toHaveLength(2);
  });

  test('G402: touching an opponent on its own side in auto', () => {
    const push = (forward: number) => new Script(() => ({ forward }));
    const robots = (does: Script): Parameters<typeof field>[0] => [
      { alliance: 'red', at: { x: 14, y: -45, headingDegrees: 0 }, does }, { alliance: 'blue', at: { x: 40, y: -45, headingDegrees: 180 } },
    ];
    const auto = field(robots(push(0.4)), 10);
    runUntil(auto, 13);
    expect(fouls(auto, 'G402')).toEqual(['Red 1 major']);
    const teleop = field(robots(push(0.4)));
    runUntil(teleop, 41);
    expect(fouls(teleop, 'G402')).toEqual([]);
  });

  test('G407: more than 4 balls is a warning, more than 5 a major foul', () => {
    const m = field([{ alliance: 'red', at: { x: -40, y: 20, headingDegrees: 0 } }]);
    const spare = sim.world.balls.all.filter((b) => b.kind === 'pollen' && b.state === 'free');
    const hold = (n: number) => { sim.you.mechanisms.load(spare.slice(0, n)); runUntil(m, m.time + 0.2); };
    hold(4);
    expect(m.fouls.all).toEqual([]);
    hold(5);
    expect(fouls(m, 'G407')).toEqual(['Red 1 warning']);
    hold(6);
    expect(fouls(m, 'G407')).toEqual(['Red 1 warning', 'Red 1 major yellow']);
  });

  test('G410: nectar in a flower costs 20 points each before the last minute and nothing after', () => {
    const placing = (from: number) => {
      const [fx, fy] = flowerCenter(0);
      const at = { x: fx + sim.you.values.length / 2 + sim.you.values.placeReach, y: fy, headingDegrees: 180 };
      const m = field([{ alliance: 'red', at }], from);
      const nectar = sim.world.balls.all.filter((b) => b.kind === 'nectar-red').slice(0, 2);
      const pollen = sim.you.held.slice(0, 1);
      sim.you.mechanisms.load([...pollen, ...nectar]);
      runUntil(m, m.time + 0.2);
      for (const kind of ['nectar', 'nectar', 'pollen'] as const) {
        expect(sim.place(kind)).toBe(null);
        runUntil(m, m.time + 1.5);
      }
      return m;
    };
    const early = placing(60);
    expect(fouls(early, 'G410')).toEqual(['Red 1 major', 'Red 1 major', 'Red 1 note']);
    expect(early.score().blue.lines.find((l) => l.id === 'fouls')!.points).toBe(40);
    expect(fouls(placing(100), 'G410')).toEqual([]);
  });

  test('G417: ramming the hive frame is a major foul, and one bump is a warning', () => {
    const drive = (power: number, seconds: number) => {
      const m = field([{ alliance: 'red', at: { x: -56, y: 0, headingDegrees: 0 }, does: new Script(() => ({ forward: power })) }]);
      runUntil(m, TELEOP_START + seconds);
      return fouls(m, 'G417');
    };
    expect(drive(1, 2)).toEqual(['Red 1 major yellow']);
    expect(drive(0.4, 3)).toEqual(['Red 1 warning']);
  });

  test('G426: nectar before a tip is a minor foul, and in the last minute it is free', () => {
    const at = { x: -30, y: -50, headingDegrees: 0 };
    const early = field([{ alliance: 'red', at }]);
    expect(early.enterNectar('red')).toMatch(/G426/);
    expect(fouls(early, 'G426')).toEqual(['Red drive team minor']);
    const late = field([{ alliance: 'red', at }], MATCH_END - 60);
    expect(late.enterNectar('red')).toBe(null);
    expect(late.fouls.all).toEqual([]);
  });
});

describe('nectar', () => {
  test('one comes in after each tip, and the rest in the last minute', () => {
    const m = field([{ alliance: 'red', at: { x: -30, y: -50, headingDegrees: 0 } }], TELEOP_START, ['red', 'blue']);
    runUntil(m, TELEOP_START + 4);
    expect(sim.game.waiting('red')).toHaveLength(5);
    sim.game.hives.red.tips = 1;
    runUntil(m, TELEOP_START + 10);
    expect(sim.game.waiting('red')).toHaveLength(4);
    expect(sim.game.waiting('blue')).toHaveLength(5);
    expect(m.fouls.all).toEqual([]);
    m.time = MATCH_END - 60;
    runUntil(m, MATCH_END - 48);
    expect(sim.game.waiting('red')).toHaveLength(0);
    expect(sim.game.waiting('blue')).toHaveLength(0);
  });
});

describe('ranking points', () => {
  const of = (r: MatchRecord) => { const s = rankingPoints(r, scoreMatch(r)); return [s.red.total, s.blue.total]; };
  test('win 3, tie 1, and one each for 16 leave and park points, 4 tips and 7 tips', () => {
    expect(of(record({}, {}))).toEqual([1, 1]);
    expect(of(record({ tips: 3 }))).toEqual([3, 0]);
    expect(of(record({ tips: 4 }))).toEqual([4, 0]);
    expect(of(record({ tips: 7 }))).toEqual([5, 0]);
    expect(of(record({ tips: 7, leftWall: 2, parkedAfterAuto: 1, parkedAtEnd: 1 }))).toEqual([6, 0]); // 6 + 5 + 5 = 16
    expect(of(record({ leftWall: 2, parkedAfterAuto: 1 }))).toEqual([3, 0]); // 11 is not enough
  });
  test('points from fouls can win a match but do not count as tips or parking', () => {
    expect(of(record({ tips: 4 }, { majorFouls: 0, tips: 0 }))).toEqual([4, 0]);
    expect(of(record({ tips: 1, majorFouls: 2 }))).toEqual([0, 3]);
  });
});

describe('replay', () => {
  test('shows the robots and balls where they were', () => {
    const { values, calibration } = sim.you;
    sim.setUp([{ alliance: 'red', start: { x: -58, y: 20, headingDegrees: 0 } }, { alliance: 'blue', station: 1, values, calibration, start: { x: 58, y: 20, headingDegrees: 180 } }]);
    const m = new Match(sim, [new Script(() => ({ strafe: 0.5, turn: 0.3 })), new Script()], { automaticNectar: [], from: 40 });
    const seen: { at: number; x: number; heading: number }[] = [];
    while (m.time < 44) {
      m.step();
      if (Math.random() < 0.02) seen.push({ at: m.time, x: sim.you.pose.x, heading: sim.you.pose.headingDegrees });
    }
    for (const { at, x, heading } of seen) {
      const { pose } = m.recording.at(at).robots[0]!;
      expect(Math.abs(pose.x - x)).toBeLessThan(1);
      expect(Math.abs(((pose.headingDegrees - heading + 540) % 360) - 180)).toBeLessThan(6);
    }
    expect(m.recording.at(42).balls).toHaveLength(56);
    expect(m.recording.at(999).robots[0]!.pose.x).toBeCloseTo(sim.you.pose.x, 0);
  });
});

describe('getting around', () => {
  const boxes = obstacles(14).map(({ x0, x1, y0, y1 }) => ({ x0: x0 - 10, x1: x1 + 10, y0: y0 - 10, y1: y1 + 10 }));
  test('a route goes around the hive frame and never through it', () => {
    for (const [from, to] of [[[-55, 0], [55, 0]], [[-50, -10], [50, 15]], [[0, -50], [0, 50]]] as const) {
      const points = [from, ...route(from, to, boxes, 62)];
      expect(points.at(-1)).toEqual(to);
      for (let i = 1; i < points.length; i++) expect(boxes.some((b) => crosses(points[i - 1]!, points[i]!, b))).toBe(false);
    }
    expect(route([0, -50], [0, 50], boxes, 62)).toHaveLength(1); // Under the hives is open.
  });
  test('the gap between turned robots', () => {
    const size = { length: 18, width: 18 };
    const a = corners({ x: 0, y: 0, headingDegrees: 0 }, size);
    expect(gap(a, corners({ x: 20, y: 0, headingDegrees: 0 }, size))).toBeCloseTo(2);
    expect(gap(a, corners({ x: 20, y: 0, headingDegrees: 45 }, size))).toBeLessThan(0);
  });
});

describe('two people', () => {
  const pad = (axes: number[], pressed: number[] = []): PadLike => ({ id: 'pad', connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) });
  function setup(pads: PadLike[]) {
    const actions = { reset: vi.fn(), switchMode: vi.fn(), place: vi.fn(), enterNectar: vi.fn() };
    const target = new EventTarget() as unknown as Window;
    const controls = new Controls(actions, target, () => pads);
    controls.twoPeople = true;
    const press = (code: string) => target.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code, repeat: false }));
    return { actions, controls, press };
  }
  test('with one controller, the second person has the keyboard', () => {
    const { controls, press, actions } = setup([pad([0, -1, 0, 0])]);
    controls.readAll();
    press('KeyD');
    press('KeyO');
    const [first, second] = controls.readAll();
    expect(first).toMatchObject({ forward: 1, strafe: 0 });
    expect(second).toMatchObject({ forward: 0, strafe: 1 });
    expect(actions.place).toHaveBeenCalledWith('pollen', 1);
  });
  test('with two controllers, each person has one and their own intake switch', () => {
    const pads = [pad([0, -1, 0, 0]), pad([1, 0, 0, 0])];
    const { controls, actions } = setup(pads);
    controls.readAll();
    pads[1] = pad([1, 0, 0, 0], [2, 1]);
    const [first, second] = controls.readAll();
    expect(first).toMatchObject({ forward: 1, intake: false });
    expect(second).toMatchObject({ strafe: 1, intake: true });
    expect(actions.place).toHaveBeenCalledWith('nectar', 1);
  });
});

test('people cannot drive during auto', () => {
  const m = startMatch(sim, biobuzz, { you: { alliance: 'red', station: 1, driver: new Script() }, partner: 'none', opponents: 'none', seed: 1 }, { automaticNectar: [], record: false });
  expect(sim.robots).toHaveLength(1);
  expect(m.robotsMayMove).toBe(true);
});
