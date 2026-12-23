/** What BIOBUZZ does during a match: hives tip, lost balls come back, and nectar comes in. */
import type { Ball, Balls } from '../physics/balls';
import type { DriveWorld } from '../physics/world';
import type { MechanismRules } from '../robot/mechanisms';
import { ALLIANCES, BALL, FIELD, FLOWER, flowerCenter, FLOWERS, HIVE_LOCAL, HIVE_START, hiveTilt, loadingZone, MATCH, ROBOT, side } from './biobuzz';
import {
  inCell, inFlower, inGarden, isParked, raisedOpening, readFlowers, tipPoint, toHive, withinOpening, type Footprint, type HiveEnd,
} from './biobuzz.referee';
import { NOTHING, scoreMatch, type AllianceRecord, type AllianceScore, type MatchRecord } from './biobuzz.scoring';
import type { Alliance, RobotPose, Vec3 } from './types';

/** A ball has to stay in a cell this long before its weight counts, so bouncing through does not tip a hive. */
const SETTLE = 0.25;
/** Seconds before field staff pick up a ball that left the field. */
const RETURN_AFTER = 1;
const LOWEST_CELL = 28;

export interface Hive {
  /** Which cell is raised, or was until this tip finishes. */
  up: HiveEnd;
  /** Seconds since it started to tip, or null when it is at rest. */
  tipping: number | null;
  degrees: number;
  tips: number;
}

export interface GameSettings {
  pollenWeight: number;
  nectarWeight: number;
  tipSeconds: number;
}

export interface RobotOnField {
  alliance: Alliance;
  pose: RobotPose;
  size: Footprint;
}

const other = (end: HiveEnd): HiveEnd => (end === 'audience' ? 'scoring' : 'audience');
const newHive = (a: Alliance): Hive => ({ up: HIVE_START[a], tipping: null, degrees: hiveTilt(HIVE_START[a]), tips: 0 });
const nectarOf = (a: Alliance) => `nectar-${a}` as const;

export class BiobuzzGame {
  readonly hives: Record<Alliance, Hive> = { red: newHive('red'), blue: newHive('blue') };
  private readonly balls: Balls;
  /** How long each ball has been in a raised cell. */
  private readonly inside = new Map<Ball, number>();
  /** How long each ball has been off the field. */
  private readonly lost = new Map<Ball, number>();
  private tipLoad = 0;
  /** Nectar each drive team has put on the field. */
  readonly entered: Record<Alliance, number> = { red: 0, blue: 0 };
  /** Nectar that left the field and went back to its drive team. */
  readonly returned: Record<Alliance, number> = { red: 0, blue: 0 };

  constructor(private readonly world: DriveWorld, private settings: GameSettings) {
    this.balls = world.balls;
    this.setSettings(settings);
  }

  setSettings(settings: GameSettings): void {
    this.settings = settings;
    this.tipLoad = tipPoint(settings.pollenWeight, settings.nectarWeight).load;
  }

  /** Settings that cannot be right, in the user's words. */
  get problems(): string[] {
    const { problem } = tipPoint(this.settings.pollenWeight, this.settings.nectarWeight);
    return problem ? [problem] : [];
  }

  /** Sets up a new match with one robot on the field, and returns the balls it starts with. */
  reset(alliance: Alliance): Ball[] {
    return this.setUp([alliance])[0]!;
  }

  /** Sets up a new match with these robots, and returns the balls each one starts with. */
  setUp(robots: readonly Alliance[]): Ball[][] {
    this.entered.red = this.entered.blue = this.returned.red = this.returned.blue = 0;
    this.inside.clear();
    this.lost.clear();
    for (const a of ALLIANCES) {
      this.hives[a] = newHive(a);
      this.world.holdElement(`hive-${a}`, this.hives[a].degrees);
    }
    for (const ball of this.balls.all) {
      if (ball.id.startsWith('tray-')) this.balls.take(ball, 'waiting', ball.start);
      else if (ball.id.startsWith('flower-')) this.balls.put(ball, offCenter(ball.start));
      else this.balls.put(ball, ball.start);
    }
    const each = ROBOT.maxBallsHeld;
    const count = { red: 0, blue: 0 };
    const loaded = robots.map((a) => this.startingPollen(a).slice(each * count[a], each * ++count[a]));
    const mine = loaded.flat();
    // G304: robots that do not show up have their pollen placed in the loading zone, against the wall.
    for (const a of ALLIANCES) {
      const zone = loadingZone(a);
      const r = BALL.pollenDiameter / 2;
      this.startingPollen(a).filter((b) => !mine.includes(b)).forEach((ball, i) => {
        this.balls.put(ball, [side(a) * (FIELD.insideHalf - r - 0.02), zone.y0 + r + i * (2 * r + 0.02), r]);
      });
    }
    return loaded;
  }

  /** Call after every physics step. */
  step(seconds: number): void {
    for (const a of ALLIANCES) this.stepHive(a, seconds);
    for (const ball of this.balls.all) this.stepLost(ball, seconds);
  }

  /** Every ball and hive has stopped moving, so the referees can count. */
  get settled(): boolean {
    return !this.lost.size && ALLIANCES.every((a) => this.hives[a].tipping === null) && this.balls.all.every((b) => b.state !== 'free' || b.resting);
  }

  /** Whether a ball is in this alliance's raised cell right now. */
  isInRaisedCell(ball: Ball, alliance: Alliance): boolean {
    return ball.state === 'free' && inCell(ball, alliance, this.hives[alliance].up, this.hives[alliance].degrees);
  }

  /** Pollen lying loose on the tiles, for drills that hand it back. */
  loosePollen(): Ball[] {
    return this.balls.all.filter((b) => b.kind === 'pollen' && b.state === 'free' && b.position[2] < b.radius + 1 && !FLOWERS.some((_, i) => inFlower(b, i)));
  }

  /** G426: nectar this drive team may put on the field right now without a foul. */
  allowedNectar(alliance: Alliance, secondsLeft: number): number {
    const left = this.waiting(alliance).length;
    if (secondsLeft <= MATCH.finalSeconds) return left;
    return Math.max(0, Math.min(left, this.hives[alliance].tips + this.returned[alliance] - this.entered[alliance]));
  }

  /** Nectar the drive team still has. */
  waiting(alliance: Alliance): Ball[] {
    return this.balls.all.filter((b) => b.state === 'waiting' && b.kind === nectarOf(alliance));
  }

  /** The drive team sets one nectar down in its loading zone (G427). Returns why it could not, or null. */
  enterNectar(alliance: Alliance, robots: readonly RobotOnField[] = []): string | null {
    const [ball] = this.waiting(alliance);
    if (!ball) return 'Your drive team has no nectar left.';
    const zone = loadingZone(alliance);
    const r = ball.radius;
    for (let x = r + 3; x < zone.x1 - zone.x0; x += r) {
      for (const across of [0, 1, -1, 2, -2]) {
        const at: Vec3 = [side(alliance) * (FIELD.insideHalf - x), (zone.y0 + zone.y1) / 2 + across * (2 * r + 0.3), r + 0.05];
        if (!this.balls.isClear(at, r + 0.1) || robots.some((robot) => nearRobot(at, r, robot))) continue;
        this.balls.put(ball, at);
        this.entered[alliance] += 1;
        return null;
      }
    }
    return 'No room in your loading zone.';
  }

  /** What would count if the match ended now. Auto points need a match clock, so they stay 0 here. */
  record(robots: readonly RobotOnField[]): MatchRecord {
    const free = this.balls.all.filter((b) => b.state === 'free');
    const count = (a: Alliance): AllianceRecord => ({
      ...NOTHING,
      tips: this.hives[a].tips,
      cellBalls: free.filter((b) => inCell(b, a, this.hives[a].up, this.hives[a].degrees)).length,
      gardenBalls: free.filter((b) => inGarden(b, a)).length,
      parkedAtEnd: robots.filter((r) => r.alliance === a && isParked(r.pose, r.size, a)).length,
    });
    return { red: count('red'), blue: count('blue'), flowers: readFlowers(free) };
  }

  score(robots: readonly RobotOnField[]): Record<Alliance, AllianceScore> {
    return scoreMatch(this.record(robots));
  }

  /** What a robot of this alliance can do with its mechanisms. */
  rulesFor(alliance: () => Alliance): MechanismRules {
    return {
      canPickUp: (ball) => {
        if (ball.kind === nectarOf(alliance() === 'red' ? 'blue' : 'red')) return false; // G408
        const [x, y] = ball.position;
        if (Math.max(Math.abs(x), Math.abs(y)) > FIELD.insideHalf) return false;
        return ball.kind === 'pollen' || !openingNear([x, y, 0], FLOWER.frontEdge); // G418
      },
      openingNear,
      aimAt: () => raisedOpening(alliance(), this.hives[alliance()].up),
      isOnTarget: (path, radius) => this.entersCell(alliance(), path, radius),
    };
  }

  private startingPollen(a: Alliance): Ball[] {
    return this.balls.all.filter((b) => b.id.startsWith(`preload-pollen-${a}/`));
  }

  private stepHive(a: Alliance, seconds: number): void {
    const hive = this.hives[a];
    if (hive.tipping !== null) {
      hive.tipping += seconds;
      const share = Math.min(1, hive.tipping / this.settings.tipSeconds);
      const from = hiveTilt(hive.up);
      // Starts slowly, and the damper slows it down again.
      hive.degrees = from + (hiveTilt(other(hive.up)) - from) * share * share * (3 - 2 * share);
      this.world.turnElement(`hive-${a}`, hive.degrees);
      if (share < 1) return;
      this.world.holdElement(`hive-${a}`, hive.degrees);
      // M 10.5.1: it counts once the hive is in its other stable state.
      hive.tipping = null;
      hive.up = other(hive.up);
      hive.tips += 1;
      for (const ball of [...this.inside.keys()]) if (side(a) * ball.position[0] > 0) this.inside.delete(ball);
      return;
    }
    let load = 0;
    for (const ball of this.balls.all) {
      if (side(a) * ball.position[0] < 0) continue;
      if (ball.state !== 'free' || ball.position[2] < LOWEST_CELL || !inCell(ball, a, hive.up, hive.degrees)) {
        this.inside.delete(ball);
        continue;
      }
      const time = (this.inside.get(ball) ?? 0) + seconds;
      this.inside.set(ball, time);
      if (time >= SETTLE) load += this.balls.ounces(ball.kind);
    }
    if (load >= this.tipLoad) hive.tipping = 0;
  }

  /** M 10.8.2: pollen goes back in at the nearest spot, and nectar goes back to its drive team. */
  private stepLost(ball: Ball, seconds: number): void {
    const [x, y] = ball.position;
    const out = Math.max(Math.abs(x), Math.abs(y)) > FIELD.outsideHalf;
    if (ball.state !== 'free' || !out) {
      if (this.lost.size) this.lost.delete(ball);
      return;
    }
    const time = (this.lost.get(ball) ?? 0) + seconds;
    this.lost.set(ball, time);
    if (time < RETURN_AFTER) return;
    this.lost.delete(ball);
    if (ball.kind !== 'pollen') {
      const tray = this.balls.all.filter((b) => b.id.startsWith(`tray-${ball.kind.slice('nectar-'.length)}/`));
      const spot = tray.find((t) => !this.balls.all.some((b) => b.state === 'waiting' && b.position === t.start)) ?? tray[0]!;
      this.balls.take(ball, 'waiting', spot.start);
      this.returned[ball.kind === 'nectar-red' ? 'red' : 'blue'] += 1;
    } else this.balls.put(ball, this.nearestSpot(ball));
  }

  private nearestSpot({ position: [x, y], radius: r }: Ball): Vec3 {
    const limit = FIELD.insideHalf - r - 0.1;
    const clamp = (v: number) => Math.max(-limit, Math.min(limit, v));
    const robots = this.world.robots.map((r) => r.footprint);
    for (let i = 0; i < 100; i++) {
      // Try the closest point, then farther along the wall on both sides, then a row further in.
      const along = Math.ceil((i % 20) / 2) * (i % 2 ? 1 : -1) * (2 * r + 0.1);
      const inward = 1 - (Math.floor(i / 20) * (2 * r + 0.1)) / limit;
      const alongX = Math.abs(x) < Math.abs(y);
      const at: Vec3 = [clamp(x + (alongX ? along : 0)) * (alongX ? 1 : inward), clamp(y + (alongX ? 0 : along)) * (alongX ? inward : 1), r + 0.05];
      if (this.balls.isClear(at, r) && !openingNear(at, 5) && !robots.some((robot) => nearRobot(at, r, robot))) return at;
    }
    return [0, 0, r];
  }

  /** The path goes in through the raised cell's opening without clipping its edge. */
  private entersCell(a: Alliance, path: readonly Vec3[], radius: number): boolean {
    const { up, degrees } = this.hives[a];
    const s = up === 'scoring' ? 1 : -1;
    for (let i = 1; i < path.length; i++) {
      const before = toHive(path[i - 1]!, a, degrees);
      const after = toHive(path[i]!, a, degrees);
      const [d0, d1] = [before[1] * s - HIVE_LOCAL.outer, after[1] * s - HIVE_LOCAL.outer];
      if (d0 < 0 || d1 >= 0) continue;
      const share = d0 / (d0 - d1);
      return withinOpening(before[0] + (after[0] - before[0]) * share, before[2] + (after[2] - before[2]) * share, radius);
    }
    return false;
  }
}

/** Real balls never stack in a perfectly straight column. This lets them lean on the pipes, as in figure 10-5. */
function offCenter([x, y, z]: Vec3): Vec3 {
  return [x + 0.06 * Math.sin(z * 5), y + 0.06 * Math.cos(z * 5), z];
}

function openingNear([x, y]: Vec3, reach: number): Vec3 | null {
  for (const { turns } of FLOWERS) {
    const [cx, cy] = flowerCenter(turns);
    if (Math.hypot(x - cx, y - cy) <= reach) return [cx, cy, FLOWER.topHeight];
  }
  return null;
}

/** Close enough to a robot that a ball would touch it. Counts the corners as a little bigger than they are. */
function nearRobot([x, y]: Vec3, radius: number, { pose, size }: Omit<RobotOnField, 'alliance'>): boolean {
  const h = (pose.headingDegrees * Math.PI) / 180;
  const forward = Math.abs((x - pose.x) * Math.cos(h) + (y - pose.y) * Math.sin(h));
  const left = Math.abs((y - pose.y) * Math.cos(h) - (x - pose.x) * Math.sin(h));
  return forward < size.length / 2 + radius && left < size.width / 2 + radius;
}
