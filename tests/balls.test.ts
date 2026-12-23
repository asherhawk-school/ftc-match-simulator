import { beforeAll, describe, expect, test } from 'vitest';
import { airDrag, type Ball } from '../src/physics/balls';
import { loadPhysics } from '../src/physics/world';
import { flightPath } from '../src/robot/flight';
import { BALL_WEIGHT, FIELD, GUESSES, side } from '../src/season/biobuzz';
import { inCell, inGarden } from '../src/season/biobuzz.referee';
import type { Vec3 } from '../src/season/types';
import { FieldHand } from './support/fieldHand';

beforeAll(loadPhysics);
const pollen = (hand: FieldHand): Ball => hand.pick('pollen', 'red');

test('all 56 balls start where they are drawn and stay there', () => {
  const hand = new FieldHand();
  expect(hand.world.balls.all).toHaveLength(56);
  hand.settle();
  for (const b of hand.world.balls.all.filter((b) => !b.id.startsWith('preload'))) {
    const moved = Math.hypot(...b.position.map((v, i) => v - b.start[i]!));
    // Pollen in flowers starts drawn as a straight column, then leans on the pipes and sits lower.
    expect(moved, `${b.id} moved ${moved.toFixed(2)} in`).toBeLessThan(b.id.startsWith('flower-') ? 2.5 : 0.5);
  }
  // Robots that are not there leave their pollen in the loading zone (G304).
  const spare = hand.world.balls.all.filter((b) => b.id.startsWith('preload') && Math.abs(b.position[0]) > 60);
  expect(spare).toHaveLength(12);
  for (const b of spare) {
    expect(Math.abs(b.position[1])).toBeGreaterThan(23.9);
    expect(Math.abs(b.position[1])).toBeLessThan(46.6);
  }
});

test('a dropped ball bounces as high as the setting says', () => {
  const hand = new FieldHand();
  const ball = pollen(hand);
  hand.world.balls.put(ball, [-35, -35, 36 + ball.radius]);
  let bounced = false;
  let top = 0;
  for (let i = 0; i < 150; i++) {
    hand.run(1 / 120);
    const low = ball.position[2] - ball.radius;
    if (low < 0.6) bounced = true;
    if (bounced) top = Math.max(top, low);
  }
  expect(Math.abs(top - GUESSES.bounceHeight)).toBeLessThan(1);
});

test('the drawn flight path is the one a ball follows', () => {
  const hand = new FieldHand();
  const ball = pollen(hand);
  const [from, speed]: [Vec3, Vec3] = [[-50, -50, 14], [70, 0, 200]];
  const path = flightPath(from, speed, airDrag(ball.radius, BALL_WEIGHT.pollen));
  hand.world.balls.put(ball, from, speed);
  for (let i = 1; i <= 90; i++) {
    hand.run(1 / 120);
    if (i % 30 === 0) expect(Math.hypot(...ball.position.map((v, k) => v - path[i]![k]!)), `after ${i} steps`).toBeLessThan(0.6);
  }
});

test('fast balls do not go through walls, cells or the floor', () => {
  const hand = new FieldHand();
  const ball = pollen(hand);
  for (const speed of [150, 300, 600]) {
    for (const [from, to] of [
      [[-50, 40, 5], [-1, 0, 0]], [[40, -50, 5], [0, -1, 0]], [[-40, -40, 30], [0, 0, -1]],
    ] as [Vec3, Vec3][]) {
      hand.world.balls.put(ball, from, [to[0] * speed, to[1] * speed, to[2] * speed]);
      hand.run(0.4);
      expect(Math.max(Math.abs(ball.position[0]), Math.abs(ball.position[1])), `${speed} in/s`).toBeLessThan(FIELD.insideHalf);
      expect(ball.position[2]).toBeGreaterThan(ball.radius - 0.3);
    }
    // Up at the underside of the raised red cell. It has to bounce off and not end up inside.
    hand.world.balls.put(ball, [-12.75, -13, 20], [0, 0, speed]);
    hand.run(0.4);
    expect(inCell(ball, 'red', 'audience', -30), `${speed} in/s from below`).toBe(false);
  }
});

describe('tipping, as field staff check it', () => {
  // GUIDE 12.3. Each ball is tossed in, one at a time.
  test.each([
    ['3 nectar and 2 pollen hold', false, 2, 0],
    ['3 nectar and 3 pollen tip', false, 3, 1],
    ['7 pollen hold', true, 7, 0],
    ['8 pollen tip', true, 8, 1],
  ])('%s', (_, emptyFirst, count, tips) => {
    for (const a of ['red', 'blue'] as const) {
      const hand = new FieldHand();
      if (emptyFirst) for (const b of hand.world.balls.all.filter((b) => b.id.startsWith(`hive-${a}`))) hand.world.balls.take(b, 'held', [0, 0, 100]);
      const { up } = hand.game.hives[a];
      hand.act({ do: 'launch', by: a, count, what: 'pollen' });
      hand.settle();
      expect(hand.game.hives[a].tips).toBe(tips);
      expect(hand.game.hives[a].up === up).toBe(tips === 0);
      expect(hand.game.record([])[a].cellBalls).toBe(tips ? 0 : count + (emptyFirst ? 0 : 3));
      if (tips) {
        // Everything fell to the floor and stayed on the field.
        for (const b of hand.world.balls.all.filter((b) => b.state === 'free' && b.position[0] * side(a) > 0)) expect(b.position[2]).toBeLessThan(30);
      }
    }
  });

  test('a ball that only passes through does not tip a hive', () => {
    const hand = new FieldHand();
    hand.act({ do: 'launch', by: 'red', count: 2, what: 'pollen' });
    hand.settle();
    const ball = pollen(hand);
    hand.toss(ball, 'red');
    hand.run(0.1);
    hand.world.balls.put(ball, [-40, -40, 2]);
    hand.settle();
    expect(hand.game.hives.red.tips).toBe(0);
  });
});

describe('balls that leave the field', () => {
  test('pollen comes back in at the nearest spot (M 10.8.2)', () => {
    const hand = new FieldHand();
    const ball = pollen(hand);
    hand.world.balls.put(ball, [80, -10, 5]);
    hand.settle();
    expect(ball.position[0]).toBeGreaterThan(60);
    expect(ball.position[0]).toBeLessThan(FIELD.insideHalf);
    expect(Math.abs(ball.position[1] + 10)).toBeLessThan(8);
  });
  test('nectar goes back to its drive team, who can bring it in through the loading zone', () => {
    const hand = new FieldHand();
    const nectar = hand.world.balls.all.find((b) => b.id === 'hive-blue/nectar-1')!;
    hand.world.balls.put(nectar, [-90, 0, 5]);
    hand.run(1.5);
    expect(nectar.state).toBe('waiting');
    expect(hand.game.waiting('blue')).toHaveLength(6);
    for (let i = 0; i < 6; i++) expect(hand.game.enterNectar('blue')).toBeNull();
    expect(hand.game.enterNectar('blue')).toContain('no nectar left');
    hand.settle();
    expect(hand.game.waiting('blue')).toHaveLength(0);
    for (const b of hand.world.balls.all.filter((b) => b.kind === 'nectar-blue' && !b.id.startsWith('hive-') || b === nectar)) {
      expect(b.position[0]).toBeGreaterThan(50);
      expect(b.position[1]).toBeLessThan(-15);
    }
  });
});

test('a new match puts everything back', () => {
  const hand = new FieldHand();
  hand.act({ do: 'launch', by: 'red', count: 3, what: 'pollen' });
  hand.settle();
  expect(hand.game.hives.red.tips).toBe(1);
  hand.game.reset('red');
  hand.settle();
  expect(hand.game.hives.red).toMatchObject({ tips: 0, up: 'audience', tipping: null });
  const { red, blue } = hand.game.record([]);
  expect([red.cellBalls, blue.cellBalls, red.gardenBalls, blue.gardenBalls]).toEqual([3, 3, 4, 4]);
  expect(hand.world.balls.all.filter((b) => inGarden(b, 'red'))).toHaveLength(4);
});
