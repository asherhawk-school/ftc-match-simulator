import { beforeAll, describe, expect, test } from 'vitest';
import type { Ball } from '../src/physics/balls';
import { loadPhysics } from '../src/physics/world';
import { FLOWERS, flowerCenter } from '../src/season/biobuzz';
import { readFlower } from '../src/season/biobuzz.scoring';
import type { BallKind } from '../src/season/types';
import { FieldHand } from './support/fieldHand';

beforeAll(loadPhysics);
const [P, R, B] = ['pollen', 'nectar-red', 'nectar-blue'] as const satisfies readonly BallKind[];
const FLOWER = 1;
const [x, y] = flowerCenter(FLOWERS[FLOWER].turns);

/** An empty flower with these balls dropped in from the top, in order. */
function fill(balls: readonly BallKind[]) {
  const hand = new FieldHand();
  const column = () => hand.world.balls.all.filter((b) => b.state === 'free' && Math.hypot(b.position[0] - x, b.position[1] - y) < 3 && b.position[2] < 30);
  for (const b of column()) hand.world.balls.take(b, 'held', [0, 0, 100]);
  // Enough of each kind, wherever it is. Only this flower matters here.
  const used = new Set<Ball>();
  for (const kind of balls) {
    const ball = hand.world.balls.all.find((b) => b.kind === kind && !used.has(b) && !b.id.startsWith(`flower-`) && !b.id.startsWith('hive-'))!;
    used.add(ball);
    hand.dropInFlower(ball, FLOWER);
    hand.run(0.6);
  }
  hand.settle();
  return { hand, column };
}

describe('figure 10-5, built with real balls', () => {
  // Dropped in this order, then: how many count, who owns it, whose nectar is lowest.
  test.each<[string, BallKind[], number, string, string]>([
    ['A', [B, P, P, P, P, B], 6, 'blue', 'blue'],
    ['B', [B, P, P, P, P], 5, 'blue', 'blue'],
    ['C', [P, B, P, P, P, P, R], 6, 'red', 'blue'],
    ['D', [P, P, P, P, P, P, P, P, R], 8, 'red', 'red'],
    ['E', [R, B, P, P], 4, 'blue', 'red'],
    ['G, without the ball that rests on top', [P, P, R, P, B, R, B], 6, 'blue', 'red'],
  ])('%s', (_, balls, counted, owner, bottom) => {
    const { hand } = fill(balls);
    const read = hand.flowers()[FLOWER]!;
    expect(read).toHaveLength(counted);
    expect(readFlower(read)).toEqual({ owner, bottom });
  });
});

test('nectar rests in the middle ring, and pollen falls through to the bottom', () => {
  const nectar = fill([R]).column()[0]!;
  expect(nectar.position[2]).toBeGreaterThan(4.3);
  expect(nectar.position[2]).toBeLessThan(5.2);
  expect(fill([P]).column()[0]!.position[2]).toBeCloseTo(1.4, 1);
});

test('pollen keeps dropping as it is taken from the bottom, and never hangs in the air', () => {
  const hand = new FieldHand();
  hand.run(1);
  for (let flower = 0; flower < 4; flower++) {
    for (let left = 4; left > 0; left--) {
      hand.act({ do: 'unflower', by: 'red', count: 1, flower }); // Fails if nothing is at the bottom.
    }
  }
});

test('a full flower holds every ball inside its pipes', () => {
  const { hand, column } = fill([P, P, P, P, P, P, P]);
  expect(column()).toHaveLength(7);
  for (const b of column()) expect(Math.hypot(b.position[0] - x, b.position[1] - y)).toBeLessThan(1.1);
  expect(hand.flowers()[FLOWER]).toHaveLength(6);
});
