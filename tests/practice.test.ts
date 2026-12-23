import { beforeAll, describe, expect, test } from 'vitest';
import type { DriverInput } from '../src/drive/controls';
import { STAND_STILL } from '../src/drive/robot';
import type { Simulation } from '../src/drive/simulation';
import { PARKED, startMatch } from '../src/match/lineup';
import { MATCH_END, TELEOP_START } from '../src/match/match';
import { PersonDriver } from '../src/match/person';
import { DriveMode } from '../src/modes/drive';
import { sessionOf } from '../src/modes/session';
import { loadPhysics } from '../src/physics/world';
import { advice, History, type Session } from '../src/practice/sessions';
import { judge, tryStrategy, type StrategyResult } from '../src/practice/strategy';
import { cycleTime, Tracker, type Cycle } from '../src/practice/tracker';
import { ComputerDriver } from '../src/season';
import { biobuzz } from '../src/season/biobuzz';
import { niceTop } from '../src/ui/lineChart';
import { newSimulation } from './support/world';

let sim: Simulation;
beforeAll(async () => {
  await loadPhysics();
  sim = newSimulation();
});

const STILL = { forward: 0, strafe: 0, turn: 0, slow: false, intake: false, launch: false } as DriverInput;
const cycle = (more: Partial<Cycle> = {}): Cycle => ({ collect: 4, aim: 3, launch: 2, back: 1, balls: 4, ...more });
const session = (more: Partial<Session> = {}): Session => ({ kind: 'cycles', at: 0, points: 20, cycles: [cycle()], shots: 10, hits: 9, tips: 1, parked: false, flowers: 0, ...more });

describe('the robot that picks up and launches by itself', () => {
  test('tips the hive without a driver, and gives control back when a stick moves', () => {
    const said: string[] = [];
    sim.reset();
    const mode = new DriveMode(sim, { showRobots: () => {}, selfDriving: () => {}, say: (m) => said.push(m) });
    mode.enter();
    mode.setSelfDriving(true);
    for (let t = 0; t < 60 && sim.game.hives.red.tips < 2; t += 0.1) mode.tick(0.1, [STILL]);
    // The first tip takes about 3 pollen, which it starts with. The second one needs balls it picked up.
    expect(sim.game.hives.red.tips).toBeGreaterThanOrEqual(2);
    expect(mode.selfDriving).toBe(true);
    mode.tick(0.1, [{ ...STILL, forward: 1 }]);
    expect(mode.selfDriving).toBe(false);
    expect(said).toEqual(['You are driving again.']);
  });
});

describe('practice drills', () => {
  test('times trips and counts shots', () => {
    const person = new PersonDriver(PARKED, new ComputerDriver('hard', 5));
    const match = startMatch(sim, biobuzz, { you: { alliance: 'red', station: 1, driver: person }, partner: 'none', opponents: 'none', seed: 5 }, { automaticNectar: ['red'], from: TELEOP_START, record: false });
    const tracker = new Tracker(sim, sim.you);
    while (match.time < TELEOP_START + 45) {
      match.step();
      tracker.step(sim.stepSeconds);
    }
    expect(tracker.cycles.length).toBeGreaterThanOrEqual(1);
    expect(tracker.hits).toBeGreaterThanOrEqual(6);
    expect(tracker.hits).toBeLessThanOrEqual(tracker.judged);
    expect(tracker.judged).toBeLessThanOrEqual(tracker.shots);
    for (const c of tracker.cycles) {
      expect(Math.min(c.collect, c.aim, c.launch, c.back)).toBeGreaterThanOrEqual(0);
      expect(c.balls).toBeGreaterThan(0);
    }
    expect(tracker.cycles.reduce((sum, c) => sum + cycleTime(c), 0)).toBeLessThanOrEqual(45);
    const s = sessionOf('cycles', match, tracker, 'red');
    expect(s).toMatchObject({ tips: sim.game.hives.red.tips, hits: tracker.hits, points: match.score().red.total });
  });

  test('counts every ball that is handed over, even when it is launched at once', () => {
    sim.reset();
    const { you } = sim;
    const tracker = new Tracker(sim, you);
    let handed = you.held.length;
    for (let i = 0; i < 8 / sim.stepSeconds; i++) {
      sim.step([{ ...STAND_STILL, launch: true }]);
      tracker.step(sim.stepSeconds);
      if (you.held.length || handed >= 12) continue;
      const balls = sim.game.loosePollen().slice(0, 4);
      you.mechanisms.load(balls);
      handed += balls.length;
      tracker.step(0);
    }
    expect(handed).toBeGreaterThanOrEqual(12);
    expect(tracker.shots).toBe(handed - you.held.length);
  });

  test('says what to work on', () => {
    const slow = advice(session({ cycles: [cycle({ aim: 9 })] }), [], 4).join(' ');
    expect(slow).toMatch(/aiming.*9\.0 of 16\.0 seconds/);
    expect(slow).not.toMatch(/Fuller loads|shots missed/);
    const wild = advice(session({ shots: 10, hits: 4, cycles: [cycle({ balls: 2 })] }), [], 4).join(' ');
    expect(wild).toMatch(/6 of 10 shots missed/);
    expect(wild).toMatch(/2\.0 balls per trip, but your robot holds 4/);
    expect(advice(session({ kind: 'accuracy', cycles: [], shots: 37, hits: 30 }), [], 4)).toEqual([expect.stringMatching(/^7 of 37 shots missed/)]);
    expect(advice(session({ kind: 'accuracy', cycles: [], shots: 37, hits: 37 }), [], 4)).toEqual(['Nothing stands out. Try to beat this one.']);
    expect(advice(session({ kind: 'last60' }), [], 4).join(' ')).toMatch(/did not park.*No flower was yours/);
  });

  test('knows a personal best, where a shorter trip is better', () => {
    const before = [session(), session({ kind: 'last60', points: 90 })];
    expect(advice(session({ cycles: [cycle({ aim: 1 })] }), before, 4)[0]).toBe('Your best yet. The best before this was 10.0 s.');
    expect(advice(session({ cycles: [cycle({ aim: 8 })] }), before, 4)[0]).toBe('Your best is still 10.0 s.');
    expect(advice(session({ kind: 'last60', points: 95 }), before, 4)[0]).toBe('Your best yet. The best before this was 90.');
  });

  test('keeps results between visits, and survives damaged ones', () => {
    const saved = new Map<string, string>();
    const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => { saved.set(k, v); } };
    expect(new History('h', storage).add(session())).toBe(true);
    expect(new History('h', storage).sessions).toEqual([session()]);
    saved.set('h', JSON.stringify([session(), { kind: 'cycles' }, null, { ...session(), cycles: [null] }]));
    expect(new History('h', storage).sessions).toHaveLength(1);
    saved.set('h', '{oops');
    expect(new History('h', storage).sessions).toEqual([]);
    expect(new History('h', null).add(session())).toBe(false);
  });

  test('graphs end at a round number', () => {
    expect([0, 3, 7, 10, 37, 118].map(niceTop)).toEqual([10, 4, 8, 10, 40, 200]);
  });
});

describe('strategy tests', () => {
  const runs = (points: number[]): StrategyResult[] => points.map((yours) => ({ yours, theirs: 0, tips: 0 }));
  test('names a winner only when luck cannot explain it', () => {
    expect(judge(new Map([['tips', runs([40, 42, 41, 39])], ['flowers', runs([20, 21, 19, 20])]])).text).toMatch(/^"Keep tipping the hive" is better, by about 21 points/);
    expect(judge(new Map([['tips', runs([40, 0, 40, 0])], ['flowers', runs([0, 38, 0, 38])]])).text).toMatch(/^Too close to call/);
  });

  test('plays the end of a match and counts only what came after', () => {
    const r = tryStrategy(sim, biobuzz, { seed: 1, focus: 'tips', left: 30, opponents: 'none' });
    // Nobody drives for blue, but a ball can still roll into or out of its garden.
    expect(Math.abs(r.theirs)).toBeLessThanOrEqual(5);
    expect(r.yours).toBeGreaterThan(0);
    // Tips before the last 30 seconds are left out.
    expect(r.tips).toBeLessThanOrEqual(sim.game.hives.red.tips);
    expect(MATCH_END - 30).toBeGreaterThan(TELEOP_START);
  });
});
