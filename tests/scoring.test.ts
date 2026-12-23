import { describe, expect, test } from 'vitest';
import { FLOWERS, flowerCenter, GUESSES } from '../src/season/biobuzz';
import { FLOWER_VOLUME, inCell, inFlower, inGarden, isParked, raisedOpening, tipPoint, touchesWall, toHive, fromHive } from '../src/season/biobuzz.referee';
import { NOTHING, readFlower, scoreMatch, type AllianceRecord } from '../src/season/biobuzz.scoring';
import type { BallKind, Vec3 } from '../src/season/types';

const [P, R, B] = ['pollen', 'nectar-red', 'nectar-blue'] as const satisfies readonly BallKind[];
const ball = (kind: BallKind, ...position: Vec3) => ({ kind, radius: kind === 'pollen' ? 1.4 : 1.8, position });
const total = (red: Partial<AllianceRecord>, blue: Partial<AllianceRecord> = {}, flowers: BallKind[][] = []) => {
  const s = scoreMatch({ red: { ...NOTHING, ...red }, blue: { ...NOTHING, ...blue }, flowers });
  return [s.red.total, s.blue.total];
};

describe('points, from table 10-2', () => {
  test.each<[string, Partial<AllianceRecord>, number, number]>([
    ['leaving the wall', { leftWall: 2 }, 6, 0],
    ['parking after auto', { parkedAfterAuto: 1 }, 5, 0],
    ['parking at the end', { parkedAtEnd: 2 }, 10, 0],
    ['hive tips', { tips: 3 }, 60, 0],
    ['balls in the raised cell', { cellBalls: 5 }, 10, 0],
    ['balls in the garden', { gardenBalls: 7 }, 7, 0],
    ['fouls, which pay the other alliance', { minorFouls: 1, majorFouls: 2 }, 0, 45],
  ])('%s', (_, record, red, blue) => expect(total(record)).toEqual([red, blue]));

  test('a flower pays its owner for every ball, and the lowest nectar 5', () => {
    expect(total({}, {}, [[P, P, B, P, R]])).toEqual([10, 5]);
    expect(total({}, {}, [[R, P, P, B], [B, P]])).toEqual([5, 8 + 4 + 5]);
    expect(total({}, {}, [[P, P, P], []])).toEqual([0, 0]);
  });
});

test('flower owners and bottom nectar match every example in figure 10-5', () => {
  const figure: Record<string, [BallKind[], string, string]> = {
    A: [[B, P, P, P, P, B], 'blue', 'blue'],
    B: [[B, P, P, P, P], 'blue', 'blue'],
    C: [[B, P, P, P, P, R], 'red', 'blue'],
    D: [[P, P, P, P, P, P, P, R], 'red', 'red'],
    E: [[R, B, P, P], 'blue', 'red'],
    F: [[B, P, P, R], 'red', 'blue'],
    G: [[P, R, P, B, R, B], 'blue', 'red'],
    H: [[P, R, P, B, R, P, B], 'blue', 'red'],
  };
  for (const [name, [balls, owner, bottom]] of Object.entries(figure)) expect(readFlower(balls), name).toEqual({ owner, bottom });
});

describe('what counts as in a flower', () => {
  const [x, y] = flowerCenter(FLOWERS[1].turns);
  const at = (kind: BallKind, z: number, off = 0) => inFlower(ball(kind, x + off, y, z), 1);
  test('a ball below the middle ring does not count, and one partly in the ring does', () => {
    expect(at(P, 1.4)).toBe(false);
    expect(at(P, 4.2)).toBe(true);
    expect(at(R, 1.8)).toBe(false);
  });
  test('figure 10-5 G and H: a ball on top counts only if it dips into the ring', () => {
    expect(at(B, FLOWER_VOLUME.top + 1.7)).toBe(true);
    expect(at(R, FLOWER_VOLUME.top + 1.9)).toBe(false);
    expect(at(R, FLOWER_VOLUME.top + 1.7, 2.6)).toBe(false);
  });
  test('a ball on the floor beside it does not count, or one in another flower', () => {
    expect(at(R, 1.8, 4)).toBe(false);
    expect(inFlower(ball(P, x, y, 10), 0)).toBe(false);
  });
});

test('gardens follow figure 10-6: any part over the tape counts', () => {
  // The blue garden, as drawn: from the end of its tape on the left to the corner on the right.
  expect(inGarden(ball(P, 45.9, 69.1, 1.4), 'blue')).toBe(false);
  expect(inGarden(ball(B, 50, 68.6, 1.8), 'blue')).toBe(true);
  expect(inGarden(ball(P, 53, 66.5, 1.4), 'blue')).toBe(false);
  expect(inGarden(ball(P, 57, 67, 1.4), 'blue')).toBe(true);
  expect(inGarden(ball(B, 60, 66.1, 1.8), 'blue')).toBe(false);
  expect(inGarden(ball(R, 64, 68, 1.8), 'blue')).toBe(true);
  expect(inGarden(ball(P, 69.1, 69.1, 1.4), 'blue')).toBe(true);
  expect(inGarden(ball(P, 69.1, 69.1, 1.4), 'red')).toBe(false);
  expect(inGarden(ball(P, -69.1, -69.1, 1.4), 'red')).toBe(true);
});

describe('robots', () => {
  const size = { length: 18, width: 18 };
  test('parking follows figure 10-7: touching the zone is enough, near it is not', () => {
    expect(isParked({ x: -61, y: 35, headingDegrees: 0 }, size, 'red')).toBe(true);
    expect(isParked({ x: -50.5, y: 35, headingDegrees: 0 }, size, 'red')).toBe(true);
    expect(isParked({ x: -49.5, y: 35, headingDegrees: 0 }, size, 'red')).toBe(false);
    expect(isParked({ x: -47, y: 35, headingDegrees: 45 }, size, 'red')).toBe(true);
    // The robot's bounding box reaches the zone's corner here, but the robot itself does not.
    expect(isParked({ x: -50, y: 15, headingDegrees: 45 }, size, 'red')).toBe(false);
    expect(isParked({ x: -61, y: 35, headingDegrees: 0 }, size, 'blue')).toBe(false);
    expect(isParked({ x: 61, y: -35, headingDegrees: 180 }, size, 'blue')).toBe(true);
  });
  test('leaving means no part touches the wall', () => {
    expect(touchesWall({ x: -61.585, y: 0, headingDegrees: 0 }, size)).toBe(true);
    expect(touchesWall({ x: -60, y: 0, headingDegrees: 0 }, size)).toBe(false);
    expect(touchesWall({ x: -58, y: 0, headingDegrees: 45 }, size)).toBe(true);
    expect(touchesWall({ x: 0, y: 61.55, headingDegrees: 90 }, size)).toBe(true);
  });
});

describe('hive', () => {
  test('the raised opening is where the manual puts it, and turning back gives the same point', () => {
    const [x, y, z] = raisedOpening('red', 'audience');
    expect(x).toBeCloseTo(-12.75);
    expect(y).toBeLessThan(-14);
    expect(z).toBeGreaterThan(53.5);
    expect(z).toBeLessThan(65.6);
    const back = fromHive(toHive([3, -8, 50], 'blue', 30), 'blue', 30);
    back.forEach((v, i) => expect(v).toBeCloseTo([3, -8, 50][i]!));
  });
  test('a ball counts for the cell it is in', () => {
    const inside = fromHive([5, -12, 0.1], 'red', -30);
    expect(inCell(ball(R, ...inside), 'red', 'audience', -30)).toBe(true);
    expect(inCell(ball(R, ...inside), 'red', 'scoring', -30)).toBe(false);
    expect(inCell(ball(R, ...inside), 'blue', 'audience', -30)).toBe(false);
    expect(inCell(ball(R, ...fromHive([5, -23, 0.1], 'red', -30)), 'red', 'audience', -30)).toBe(false);
  });
  test('the tipping load sits between what tips a hive and what does not', () => {
    const [p, n] = [GUESSES.pollenWeightOunces, GUESSES.nectarWeightOunces];
    const { load, problem } = tipPoint(p, n);
    expect(problem).toBeNull();
    for (const [pollen, nectar, tips] of [[8, 0, true], [7, 0, false], [3, 3, true], [2, 3, false]] as const) {
      expect(pollen * p + nectar * n > load, `${pollen} pollen and ${nectar} nectar`).toBe(tips);
    }
    expect(tipPoint(1, 1.2).problem).toContain('1.20');
    expect(tipPoint(1, 1.8).problem).not.toBeNull();
  });
});
