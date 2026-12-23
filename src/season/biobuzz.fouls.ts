/**
 * Calls the fouls a simulator can see. The manual leaves many of them to how a
 * referee sees them, so this is what a referee is likely to call, not a ruling.
 * The guesses behind that are in JUDGEMENT and PIN in biobuzz.ts.
 */
import { boxCorners, corners, gap } from '../drive/shapes';
import type { Ball, Balls } from '../physics/balls';
import type { Chassis } from '../physics/chassis';
import { ALLIANCES, FIELD, FLOWERS, JUDGEMENT, MATCH, obstacles, PIN, ROBOT } from './biobuzz';
import { inFlower } from './biobuzz.referee';
import type { Alliance, Vec2 } from './types';

export interface Penalty {
  /** Seconds since the match started. */
  at: number;
  alliance: Alliance;
  /** Who did it, such as "Red 1". */
  who: string;
  rule: string;
  /** `note` has no penalty: the manual is unclear, or it is only worth knowing. */
  size: 'note' | 'warning' | 'minor' | 'major';
  yellowCard?: true;
  text: string;
}

export interface WatchedRobot {
  name: string;
  alliance: Alliance;
  height: number;
  chassis: Chassis;
  held: readonly Ball[];
}

export interface FoulClock {
  /** Seconds since the match started. */
  time: number;
  auto: boolean;
  /** Seconds left in the match. */
  left: number;
}

interface Pin {
  count: number;
  away: number;
  from: readonly [Vec2, Vec2];
  called: number;
}

/** Flowers and pins do not need checking 120 times a second. */
const LOOK_EVERY = 0.05;
const TOUCHING = 0.5;
const nameOf = (a: Alliance) => (a === 'red' ? 'Red' : 'Blue');

export class Fouls {
  readonly all: Penalty[] = [];
  private readonly inFlower = new Set<Ball>();
  /** Pollen that robots have held, so pollen that starts in a flower is not mistaken for placed. */
  private readonly handled = new Map<Ball, WatchedRobot>();
  private readonly holding = new Map<WatchedRobot, number>();
  private readonly once = new Set<string>();
  private readonly bumps = new Map<WatchedRobot, number[]>();
  private readonly pins = new Map<string, Pin>();
  private readonly frames: ReadonlyMap<WatchedRobot, readonly (readonly Vec2[])[]>;
  private readonly blocks: ReadonlyMap<WatchedRobot, readonly (readonly Vec2[])[]>;
  private wait = 0;
  private started = false;

  constructor(private readonly balls: Balls, private readonly robots: readonly WatchedRobot[]) {
    const boxes = new Map(robots.map((r) => [r, obstacles(r.height).map(boxCorners)] as const));
    this.blocks = boxes;
    this.frames = new Map([...boxes].map(([r, all]) => [r, all.slice(0, 2)]));
  }

  points(alliance: Alliance): { minorFouls: number; majorFouls: number } {
    const mine = this.all.filter((p) => p.alliance === alliance);
    return { minorFouls: mine.filter((p) => p.size === 'minor').length, majorFouls: mine.filter((p) => p.size === 'major').length };
  }

  /** G426. Call when a drive team put a nectar on the field that it was not allowed to yet. */
  earlyNectar(alliance: Alliance, { time }: FoulClock): void {
    this.all.push({ at: time, alliance, who: `${nameOf(alliance)} drive team`, rule: 'G426', size: 'minor', text: 'Put nectar on the field before it was allowed.' });
  }

  /** How long this robot has been pinning someone, in seconds. */
  pinning(robot: WatchedRobot): number {
    return Math.max(0, ...[...this.pins].filter(([key]) => key.startsWith(`${robot.name}>`)).map(([, p]) => p.count));
  }

  /** Call after every physics step while the match runs. */
  step(seconds: number, clock: FoulClock): void {
    for (const robot of this.robots) this.watchFrame(robot, clock);
    this.wait -= seconds;
    if (this.wait > 0) return;
    this.wait += LOOK_EVERY;
    for (const robot of this.robots) this.watchHeld(robot, clock);
    this.watchFlowers(clock);
    if (clock.auto) this.watchAuto(clock);
    this.watchPins(LOOK_EVERY, clock);
    this.started = true;
  }

  private call(robot: WatchedRobot, { time }: FoulClock, rule: string, size: Penalty['size'], text: string, yellowCard = false): void {
    this.all.push({ at: time, alliance: robot.alliance, who: robot.name, rule, size, text, ...(yellowCard && { yellowCard }) });
  }

  /** For rules with a penalty "per MATCH". */
  private first(robot: WatchedRobot, what: string): boolean {
    const key = `${robot.name}/${what}`;
    if (this.once.has(key)) return false;
    this.once.add(key);
    return true;
  }

  private watchHeld(robot: WatchedRobot, clock: FoulClock): void {
    const { held, chassis } = robot;
    const before = this.holding.get(robot) ?? held.length;
    this.holding.set(robot, held.length);
    for (const ball of held) {
      if (this.handled.get(ball) === robot) continue;
      this.handled.set(ball, robot);
      // G402.A: it took a ball from the other side. A ball is where its robot is once it is held.
      if (clock.auto && this.started && onOtherSide(robot, chassis.pose.x) && this.first(robot, 'G402')) {
        this.call(robot, clock, 'G402', 'major', "Took a ball from the other alliance's side during auto.");
      }
    }
    if (held.length <= ROBOT.maxBallsHeld || held.length <= before) return;
    const many = held.length > ROBOT.maxBallsHeld + 1;
    if (!many && this.first(robot, 'G407 warning')) this.call(robot, clock, 'G407', 'warning', `Held ${held.length} balls. The limit is ${ROBOT.maxBallsHeld}.`);
    else if (this.first(robot, 'G407')) this.call(robot, clock, 'G407', 'major', `Held ${held.length} balls${many ? '' : ', again'}. The limit is ${ROBOT.maxBallsHeld}.`, true);
  }

  private watchFlowers(clock: FoulClock): void {
    for (const ball of this.balls.all) {
      const inside = ball.state === 'free' && ball.position[2] > 3 && FLOWERS.some((_, i) => inFlower(ball, i));
      if (!inside) this.inFlower.delete(ball);
      else if (!this.inFlower.has(ball)) {
        this.inFlower.add(ball);
        if (!this.started || clock.left <= MATCH.finalSeconds) continue;
        const robot = this.handled.get(ball);
        if (!robot) continue;
        this.handled.delete(ball);
        if (ball.kind !== 'pollen') this.call(robot, clock, 'G410', 'major', 'Put nectar in a flower before the last 60 seconds.');
        else if (this.first(robot, 'early pollen')) this.call(robot, clock, 'G410', 'note', 'Put pollen in a flower before the last 60 seconds. The manual is unclear about a penalty, so none was given.');
      }
    }
  }

  private watchFrame(robot: WatchedRobot, clock: FoulClock): void {
    const { impact, footprint } = robot.chassis;
    if (impact < JUDGEMENT.bumpSpeed) return;
    const shape = corners(footprint.pose, footprint.size);
    if (!this.frames.get(robot)!.some((f) => gap(shape, f) < TOUCHING)) return;
    if (this.robots.some((r) => r.alliance !== robot.alliance && touching(shape, r))) return; // It may have been pushed.
    const recent = (this.bumps.get(robot) ?? []).filter((t) => clock.time - t < JUDGEMENT.bumpSeconds);
    if (recent.length && clock.time - recent.at(-1)! < 0.5) return; // Still the same hit.
    recent.push(clock.time);
    this.bumps.set(robot, recent);
    const hard = impact >= JUDGEMENT.ramSpeed;
    if (hard || recent.length >= JUDGEMENT.bumps) {
      if (this.first(robot, 'G417')) this.call(robot, clock, 'G417', 'major', hard ? 'Rammed the hive frame at high speed.' : 'Hit the hive frame again and again.', true);
    } else if (this.first(robot, 'G417 warning')) this.call(robot, clock, 'G417', 'warning', 'Bumped into the hive frame.');
  }

  private watchAuto(clock: FoulClock): void {
    for (const robot of this.robots) {
      const shape = corners(robot.chassis.pose, robot.chassis.size);
      const hit = this.robots.find((r) => r.alliance !== robot.alliance && onOtherSide(robot, r.chassis.pose.x) && touching(shape, r));
      if (hit && this.first(robot, 'G402')) this.call(robot, clock, 'G402', 'major', `Touched ${hit.name} on its own side during auto.`);
    }
  }

  /** G421. A robot counts as pinned when an opponent holds it against the field or against another robot. */
  private watchPins(seconds: number, clock: FoulClock): void {
    const shapes = new Map(this.robots.map((r) => [r, corners(r.chassis.pose, r.chassis.size)]));
    for (const by of this.robots) {
      for (const held of this.robots) {
        if (by.alliance === held.alliance) continue;
        const key = `${by.name}>${held.name}`;
        const apart = gap(shapes.get(by)!, shapes.get(held)!);
        let pin = this.pins.get(key);
        if (!pin && apart > TOUCHING) continue;
        const [vx, vy] = held.chassis.velocity;
        const trying = Math.max(...held.chassis.powers.map(Math.abs)) > JUDGEMENT.tryingPower;
        const stuck = apart < TOUCHING && trying && Math.hypot(vx, vy) < JUDGEMENT.heldSpeed && this.isAgainst(held, by, shapes);
        const at = [place(by), place(held)] as const;
        if (!pin) {
          if (!stuck) continue;
          this.pins.set(key, (pin = { count: 0, away: 0, from: at, called: 0 }));
        }
        const moved = Math.max(...at.map(([x, y], i) => Math.hypot(x - pin.from[i]![0], y - pin.from[i]![1])));
        pin.away = apart >= PIN.apart || moved >= PIN.apart ? pin.away + seconds : 0;
        if (pin.away > PIN.seconds) {
          this.pins.delete(key);
          continue;
        }
        if (!stuck || pin.away > 0) continue;
        pin.count += seconds;
        if (pin.count > PIN.seconds * (pin.called + 1)) {
          pin.called += 1;
          this.call(by, clock, 'G421', 'major', pin.called === 1 ? `Pinned ${held.name} for more than ${PIN.seconds} seconds.` : `Kept pinning ${held.name}.`);
        }
      }
    }
  }

  private isAgainst(held: WatchedRobot, by: WatchedRobot, shapes: ReadonlyMap<WatchedRobot, readonly Vec2[]>): boolean {
    const shape = shapes.get(held)!;
    if (shape.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > FIELD.insideHalf - TOUCHING)) return true;
    if (this.blocks.get(held)!.some((b) => gap(shape, b) < TOUCHING)) return true;
    return this.robots.some((r) => r !== held && r !== by && gap(shape, shapes.get(r)!) < TOUCHING);
  }
}

const place = ({ chassis: { pose } }: WatchedRobot): Vec2 => [pose.x, pose.y];
const onOtherSide = ({ alliance }: WatchedRobot, x: number) => (alliance === ALLIANCES[0] ? x > 0 : x < 0);
const touching = (shape: readonly Vec2[], { chassis }: WatchedRobot) => gap(shape, corners(chassis.pose, chassis.size)) < TOUCHING;
