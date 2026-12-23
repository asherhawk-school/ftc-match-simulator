/** Plays a written match with real balls in the real physics. Robots are only places on the floor here. */
import { calibrate } from '../../src/drive/calibrate';
import { STEP } from '../../src/drive/model';
import { buildField } from '../../src/field/buildField';
import type { Ball } from '../../src/physics/balls';
import { DriveWorld } from '../../src/physics/world';
import { placeholderProfile } from '../../src/robot/profile';
import { ALLIANCES, biobuzz, FIELD, flowerCenter, FLOWERS, garden, HIVE_LOCAL, side } from '../../src/season/biobuzz';
import { BiobuzzGame, type RobotOnField } from '../../src/season/biobuzz.game';
import { fromHive, inGarden, isParked, readFlowers, touchesWall } from '../../src/season/biobuzz.referee';
import { NOTHING, scoreMatch, type AllianceRecord, type AllianceScore } from '../../src/season/biobuzz.scoring';
import type { Alliance, RobotPose, Vec3 } from '../../src/season/types';
import { AUTO_END, MATCH_END, type Example, type ExampleAction } from './examples';

/** Quiet stretches end when everything has stopped, or after this many seconds. */
const QUIET = 8;
const ACROSS = [0, 5, -5, 2.5, -2.5, 7, -7, 1];

const { values } = placeholderProfile();
const SIZE = { length: 18, width: 18 };
const start = (a: Alliance, robot: number): RobotPose => ({ x: side(a) * (FIELD.insideHalf - 9), y: side(a) * (robot === 1 ? 0 : 50), headingDegrees: a === 'red' ? 0 : 180 });

export class FieldHand {
  readonly world: DriveWorld;
  readonly game: BiobuzzGame;
  clock = 0;
  private readonly robots: (RobotOnField & { number: number })[] = ALLIANCES.flatMap((a) => [1, 2].map((number) => ({ alliance: a, number, size: SIZE, pose: start(a, number) })));
  private readonly fouls = { red: { minor: 0, major: 0 }, blue: { minor: 0, major: 0 } };
  private auto: Record<Alliance, { leftWall: number; parkedAfterAuto: number }> | null = null;
  private tossed = 0;
  private dropped = 0;
  private guardGardens = false;
  /** Balls put in a garden on purpose. */
  private readonly placed = new Set<Ball>();

  constructor() {
    this.world = new DriveWorld(biobuzz, buildField(biobuzz), calibrate(values).constants, values, start('red', 1));
    this.game = new BiobuzzGame(this.world, values);
    this.game.reset('red').forEach((ball, i) => this.world.balls.put(ball, [-40 - 3 * i, 0, 1.4]));
  }

  run(seconds: number): void {
    for (let t = 0; t < seconds - 1e-9; t += STEP) {
      this.world.step({ forward: 0, strafe: 0, turn: 0 });
      this.game.step(STEP);
      if (this.guardGardens) this.keepOutOfGardens();
    }
    this.clock += seconds;
  }

  /** Runs until nothing moves. Says how long that took, or throws if it never does. */
  settle(limit = 25): number {
    for (let t = 0; t < limit; t += 0.25) {
      if (this.game.settled) return t;
      this.run(0.25);
    }
    const moving = this.world.balls.all.filter((b) => b.state === 'free' && !b.resting).map((b) => `${b.id} at ${b.position.map((v) => v.toFixed(1))}`);
    throw new Error(`Still moving after ${limit} s: ${moving.join('; ')}`);
  }

  play(example: Example): Record<Alliance, AllianceScore> {
    this.guardGardens = true;
    for (const { at, action } of example.events) {
      if (at > AUTO_END) this.endAuto();
      this.waitUntil(at);
      this.act(action);
    }
    this.endAuto();
    this.waitUntil(MATCH_END);
    this.settle(); // M 10.5: points are assessed after everything stops.
    return this.score();
  }

  score(): Record<Alliance, AllianceScore> {
    const record = this.game.record(this.robots);
    const full = (a: Alliance): AllianceRecord => ({ ...NOTHING, ...record[a], ...this.auto?.[a], minorFouls: this.fouls[a].minor, majorFouls: this.fouls[a].major });
    return scoreMatch({ red: full('red'), blue: full('blue'), flowers: record.flowers });
  }

  act(action: ExampleAction): void {
    const balls = this.world.balls;
    switch (action.do) {
      case 'launch':
        for (let i = 0; i < action.count; i++) {
          this.toss(this.pick(action.what, action.by), action.by);
          this.run(0.3);
        }
        break;
      case 'flower':
        for (let i = 0; i < action.count; i++) {
          this.dropInFlower(this.pick(action.what, action.by), action.flower);
          this.run(0.4);
        }
        break;
      case 'unflower':
        for (let i = 0; i < action.count; i++) {
          const [x, y] = flowerCenter(FLOWERS[action.flower]!.turns);
          const bottom = balls.all.find((b) => b.state === 'free' && b.kind === 'pollen' && b.position[2] < 2.4 && Math.hypot(b.position[0] - x, b.position[1] - y) < 2.4);
          if (!bottom) throw new Error('There is no pollen at the bottom of this flower');
          balls.take(bottom, 'held', [0, 0, 100]);
          this.run(0.8);
        }
        break;
      case 'garden':
        for (let i = 0; i < action.count; i++) {
          const ball = this.pick(action.what, action.by);
          const s = side(action.garden);
          const spot = [0, 1, 2].map((k): Vec3 => [s * (56 - k * 3.8), s * (FIELD.insideHalf - ball.radius - 0.1), ball.radius + 0.1]).find((p) => balls.isClear(p, ball.radius));
          if (!spot) throw new Error('This garden has no room left');
          this.placed.add(ball);
          balls.put(ball, spot);
          this.run(0.2);
        }
        break;
      case 'ungarden':
        for (let i = 0; i < action.count; i++) balls.take(balls.all.find((b) => b.state === 'free' && b.kind === 'pollen' && inGarden(b, action.garden))!, 'held', [0, 0, 100]);
        break;
      case 'leave':
      case 'away':
        this.robot(action.by, action.robot).pose = { x: side(action.by) * 40, y: side(action.by) * 20 * action.robot, headingDegrees: 30 };
        break;
      case 'park':
        this.robot(action.by, action.robot).pose = { x: side(action.by) * 52, y: -side(action.by) * (15 + 15 * action.robot), headingDegrees: 10 };
        break;
      case 'foul':
        this.fouls[action.by][action.size] += action.count;
        break;
      case 'end':
    }
  }

  dropInFlower(ball: Ball, flower: number): void {
    const [cx, cy] = flowerCenter(FLOWERS[flower]!.turns);
    // Nobody drops a ball exactly in the middle.
    const [x, y] = [cx + 0.1 * Math.sin(++this.dropped * 2), cy + 0.1 * Math.cos(this.dropped * 2)];
    this.world.balls.put(ball, [x, y, this.world.balls.clearHeight([x, y, 23 + ball.radius], ball.radius)]);
  }

  /** An easy throw in through the opening of the raised cell. */
  toss(ball: Ball, a: Alliance): void {
    const { up, degrees } = this.game.hives[a];
    const s = up === 'scoring' ? 1 : -1;
    const x = ACROSS[this.tossed++ % ACROSS.length]!;
    const from: Vec3 = [x, s * (HIVE_LOCAL.outer + 4), HIVE_LOCAL.floor + 6];
    const at = fromHive(from, a, degrees);
    const toward = fromHive([x, from[1] - s * 50, from[2]], a, degrees);
    this.world.balls.put(ball, at, [0, 1, 2].map((i) => toward[i]! - at[i]!) as unknown as Vec3);
  }

  /** A ball nobody is using: not in a cell, flower or garden. Nectar can also come from the drive team. */
  pick(what: 'pollen' | 'nectar', a: Alliance): Ball {
    const kind = what === 'pollen' ? 'pollen' : (`nectar-${a}` as const);
    const loose = this.world.balls.all.filter((b) => b.kind === kind && b.state === 'free' && b.position[2] < 5
      && !inGarden(b, 'red') && !inGarden(b, 'blue') && !FLOWERS.some(({ turns }) => near(b, flowerCenter(turns))));
    const ball = loose[0] ?? (what === 'nectar' ? this.game.waiting(a)[0] : undefined);
    if (!ball) throw new Error(`No ${what} left for ${a}`);
    return ball;
  }

  flowers() {
    return readFlowers(this.world.balls.all.filter((b) => b.state === 'free'));
  }

  private waitUntil(at: number): void {
    const gap = at - this.clock;
    if (gap < -0.7) throw new Error(`Too much happens before ${at} s`);
    for (let t = 0; t < Math.min(gap, QUIET) && !this.game.settled; t += 0.1) this.run(0.1);
    this.clock = Math.max(this.clock, at);
  }

  private endAuto(): void {
    this.auto ??= Object.fromEntries(ALLIANCES.map((a) => {
      const mine = this.robots.filter((r) => r.alliance === a);
      return [a, {
        leftWall: mine.filter((r) => !touchesWall(r.pose, r.size)).length,
        parkedAfterAuto: mine.filter((r) => isParked(r.pose, r.size, a)).length,
      }];
    })) as Record<Alliance, { leftWall: number; parkedAfterAuto: number }>;
  }

  /** Written matches do not say where fallen balls roll, so none may roll into a garden or knock a ball out of one. */
  private keepOutOfGardens(): void {
    for (const b of this.world.balls.all) {
      const [x, y, z] = b.position;
      if (b.resting || z > 4 || this.placed.has(b)) continue;
      const a = x < 0 ? 'red' : 'blue';
      const g = garden(a);
      const away = Math.hypot(Math.max(g.x0 - x, 0, x - g.x1), Math.max(g.y0 - y, 0, y - g.y1));
      if (away < 8 && !b.id.startsWith('garden-')) this.world.balls.put(b, [x - side(a) * 4, y - side(a) * 4, b.radius]);
    }
  }

  private robot(a: Alliance, number: number): RobotOnField {
    return this.robots.find((r) => r.alliance === a && r.number === number)!;
  }
}

const near = (b: Ball, [x, y]: readonly [number, number]) => Math.hypot(b.position[0] - x, b.position[1] - y) < 4.5;
