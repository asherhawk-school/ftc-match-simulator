/** Computer drivers that play BIOBUZZ. They follow the same rules and use the same mechanisms as you. */
import { turnBetween } from '../drive/angles';
import { startPower } from '../drive/model';
import { grow, route, steer } from '../drive/navigate';
import { STAND_STILL, type Orders, type SimRobot } from '../drive/robot';
import { boxCorners, corners, gap, type Box } from '../drive/shapes';
import type { Driver, Situation } from '../match/match';
import type { Ball } from '../physics/balls';
import { bell, seededRandom } from '../robot/mechanisms';
import { FIELD, FLOWER, flowerCenter, FLOWERS, loadingZone, MATCH, obstacles, side } from './biobuzz';
import { inFlower, inGarden, raisedOpening, readFlowers } from './biobuzz.referee';
import { readFlower } from './biobuzz.scoring';
import type { RobotPose, Vec2 } from './types';

export type Skill = 'easy' | 'medium' | 'hard';
/** What a robot puts first in the last minute. Only used to compare strategies. */
export type Focus = 'tips' | 'flowers' | 'both';

interface Ability {
  /** Share of full power it dares to use. */
  speed: number;
  /** Seconds it takes to decide what to do next. */
  pause: number;
  /** Degrees it aims wrong by, on average. */
  aimError: number;
  /** Balls it wants before it goes to launch. */
  load: number;
  /** Checks that the shot lines up before it launches. */
  careful: boolean;
  /** Which of the alliance's two robots go for flowers in the last minute. */
  flowers: readonly number[];
  /** Drives back to park at the end of auto. */
  parksInAuto: boolean;
}
/** GUESSES at what teams of different strength can do. */
const ABILITY: Record<Skill, Ability> = {
  easy: { speed: 0.4, pause: 1.6, aimError: 4, load: 2, careful: false, flowers: [], parksInAuto: false },
  medium: { speed: 0.65, pause: 0.6, aimError: 1.8, load: 3, careful: true, flowers: [2], parksInAuto: false },
  hard: { speed: 0.95, pause: 0.1, aimError: 0.5, load: 4, careful: true, flowers: [1, 2], parksInAuto: true },
};

type Task =
  | { kind: 'pick up'; ball: Ball; goal: RobotPose }
  | { kind: 'launch'; goal: RobotPose; up: string }
  | { kind: 'place'; flower: number; goal: RobotPose }
  | { kind: 'park'; goal: RobotPose }
  | { kind: 'wait'; goal: RobotPose };

const THINK_EVERY = 0.1;
/** Robots keep their middle this far from things, in inches: half of a turned robot. */
const CLEAR = 12.8;
const ROBOT_CLEAR = 20;
const INTAKE_ANGLE = [0, 180, 90, -90] as const;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const distance = (a: RobotPose, b: RobotPose) => Math.hypot(a.x - b.x, a.y - b.y);

export class ComputerDriver implements Driver {
  task: Task | null = null;
  private readonly ability: Ability;
  private readonly random: () => number;
  private blocks: readonly Box[] = [];
  private path: Vec2[] = [];
  private thinkWait = 0;
  private pause = 0;
  private atGoal = 0;
  private aimOffset = 0;
  private busy = 0;
  private escape: { left: number; forward: number; strafe: number } | null = null;
  private lastSeen = { x: 0, y: 0, time: 0 };
  /** Balls and flowers that did not work out, and when to try them again. */
  private readonly avoid = new Map<Ball | string, number>();
  private readonly spots = new Map<string, RobotPose[]>();

  constructor(skill: Skill, seed: number, public focus: Focus = 'both') {
    this.ability = ABILITY[skill];
    this.random = seededRandom(seed);
  }

  /** Whether this robot can score from anywhere. Null until it has looked. */
  get canScore(): boolean | null {
    return this.spots.size ? [...this.spots.values()].some((list) => list.length > 0) : null;
  }

  orders(robot: SimRobot, match: Situation): Orders {
    const seconds = match.sim.stepSeconds;
    this.thinkWait -= seconds;
    this.pause -= seconds;
    this.busy -= seconds;
    if (this.thinkWait <= 0) {
      this.thinkWait += THINK_EVERY;
      this.think(robot, match);
    }
    if (this.escape) {
      this.escape.left -= seconds;
      const { forward, strafe, left } = this.escape;
      if (left <= 0) this.escape = null;
      return { ...STAND_STILL, forward, strafe };
    }
    const { task } = this;
    if (!task) return STAND_STILL;
    return this.work(robot, match, task);
  }

  private work(robot: SimRobot, match: Situation, task: Task): Orders {
    const pose = robot.pose;
    const { speed } = this.ability;
    const near = distance(pose, task.goal);
    const { topSpeed, stopDistance } = robot.values;
    const drive = steer(pose, this.path.length ? this.path : [[task.goal.x, task.goal.y]], task.goal.headingDegrees, {
      speed, topSpeed, braking: (topSpeed * topSpeed) / (2 * stopDistance) / 2,
      startTurn: startPower(robot.calibration.constants).turn,
    });
    const still = { forward: 0, strafe: 0, turn: 0 };
    const orders: Orders = { ...STAND_STILL, ...drive };
    const lined = near < 1.6 && Math.abs(turnBetween(pose.headingDegrees, task.goal.headingDegrees)) < 1.6;
    const [vx, vy] = robot.chassis.velocity;
    const stopped = Math.hypot(vx, vy) < 4;
    switch (task.kind) {
      case 'pick up':
        orders.intake = near < 30;
        break;
      case 'launch': {
        if (!lined) break;
        Object.assign(orders, still);
        const ready = stopped && match.sim.game.hives[robot.alliance].tipping === null;
        orders.launch = ready && (!this.ability.careful || robot.mechanisms.preview(pose, robot.chassis.velocity)?.onTarget === true);
        break;
      }
      case 'place':
        if (near > 2.2 || !stopped || this.busy > 0 || !robot.mechanisms.placeTarget(pose)) break;
        this.busy = robot.values.placeTime + 0.35;
        orders.place = robot.held.some((b) => b.kind !== 'pollen') ? 'nectar' : 'pollen';
        break;
      case 'park':
        if (near < 2.5) Object.assign(orders, still);
        break;
      case 'wait':
    }
    return orders;
  }

  private think(robot: SimRobot, match: Situation): void {
    const { time } = match.clock;
    if (!this.blocks.length) this.blocks = obstacles(robot.height);
    for (const [what, until] of this.avoid) if (until <= time) this.avoid.delete(what);
    if (this.escape) return;
    if (this.isStuck(robot, match)) {
      const a = this.random() * 2 * Math.PI;
      this.escape = { left: 0.45 + this.random() * 0.3, forward: 0.5 * Math.cos(a), strafe: 0.5 * Math.sin(a) };
      if (this.task?.kind === 'pick up') this.avoid.set(this.task.ball, time + 5);
      this.task = null;
      return;
    }
    if (this.task && !this.stillGood(robot, match, this.task)) {
      this.task = null;
      this.pause = this.ability.pause * (0.6 + 0.8 * this.random());
    }
    const parking = this.parkTime(robot, match);
    if (parking && this.task?.kind !== 'park') this.task = { kind: 'park', goal: parking };
    if (!this.task && this.pause <= 0) {
      this.task = this.choose(robot, match);
      this.atGoal = 0;
      this.aimOffset = this.ability.aimError * bell(this.random);
      if (this.task?.kind === 'launch') this.task.goal = this.aimed(robot, match, this.task.goal);
    }
    if (this.task) this.path = this.routeTo(robot, match, this.task.goal);
  }

  /** Whether to keep going with a task. Also follows a ball that rolls. */
  private stillGood(robot: SimRobot, match: Situation, task: Task): boolean {
    const { time, left } = match.clock;
    const near = distance(robot.pose, task.goal);
    this.atGoal = near < 2.2 ? this.atGoal + THINK_EVERY : 0;
    switch (task.kind) {
      case 'pick up': {
        const { ball } = task;
        if (ball.state !== 'free' || ball.position[2] > ball.radius + 1.5 || robot.held.length >= Math.min(4, robot.values.capacity)) return false;
        const goal = this.approach(robot, ball);
        if (!goal || this.atGoal > 0.9 + robot.values.intakeTime) {
          this.avoid.set(ball, time + 6);
          return false;
        }
        task.goal = goal;
        return true;
      }
      case 'launch': {
        const hive = match.sim.game.hives[robot.alliance];
        if (!robot.held.length || hive.up !== task.up || hive.tipping !== null) return false;
        if (this.atGoal > 1.5 + robot.held.length * robot.values.launchTime * 1.5) {
          this.avoid.set(spotName(task.goal), time + 8);
          return false;
        }
        return true;
      }
      case 'place': {
        const mine = robot.held.some((b) => b.kind !== 'pollen') || readFlower(this.flowers(match)[task.flower]!).owner === robot.alliance;
        if (!robot.held.length || !mine || this.isFull(match, task.flower)) return false;
        if (this.atGoal > 3) {
          this.avoid.set(FLOWERS[task.flower]!.id, time + 8);
          return false;
        }
        return true;
      }
      case 'park':
        return match.clock.phase !== 'teleop' || left < 20;
      case 'wait':
        return this.pause > 0;
    }
  }

  private choose(robot: SimRobot, match: Situation): Task | null {
    const auto = match.clock.phase === 'auto';
    const last = match.clock.left <= MATCH.finalSeconds;
    const { held } = robot;
    const goesForFlowers = last && robot.values.placer === 1 && this.focus !== 'tips' && (this.focus === 'flowers' || this.ability.flowers.includes(robot.station));
    if (goesForFlowers) {
      const place = this.bestFlower(robot, match);
      if (place) return place;
    }
    const full = Math.min(this.ability.load, robot.values.capacity);
    const nectarOnly = goesForFlowers && this.nectarAround(robot, match);
    const pick = held.length < full || nectarOnly ? this.bestBall(robot, match, auto, nectarOnly) : null;
    if (held.length && (held.length >= full || !pick || (auto && held.length >= 3))) {
      const spot = this.bestSpot(robot, match, auto);
      if (spot) return spot;
    }
    return pick ?? { kind: 'wait', goal: robot.pose };
  }

  // ---- where to pick up

  private bestBall(robot: SimRobot, match: Situation, ownSide: boolean, nectarOnly: boolean): Task | null {
    if (robot.held.length >= robot.values.capacity) return null;
    const rules = match.sim.game.rulesFor(() => robot.alliance);
    const others = match.sim.robots.filter((r) => r !== robot);
    const last = match.clock.left <= MATCH.finalSeconds;
    const flowers = last ? this.flowers(match).map((f) => readFlower(f).owner) : [];
    const claimed = this.claims(robot, match);
    let best: { task: Task; cost: number } | null = null;
    for (const ball of match.sim.world.balls.all) {
      if (ball.state !== 'free' || ball.position[2] > ball.radius + 1 || this.avoid.has(ball) || claimed.has(ball)) continue;
      const nectar = ball.kind !== 'pollen';
      if (nectarOnly && !nectar) continue;
      const [x, y] = ball.position;
      if (ownSide && side(robot.alliance) * x < 12) continue; // G402
      if (inGarden(ball, robot.alliance) || !rules.canPickUp(ball)) continue;
      const flower = flowerAt([x, y]);
      if (flower >= 0 && last && flowers[flower] === robot.alliance) continue;
      const away = Math.hypot(x - robot.pose.x, y - robot.pose.y);
      let cost = away + (flower >= 0 ? 8 : 0);
      if (best && cost > best.cost) continue;
      if (others.some((r) => Math.hypot(x - r.pose.x, y - r.pose.y) < Math.min(16, away))) cost += 25;
      const goal = this.approach(robot, ball);
      if (!goal) continue;
      cost += Math.abs(turnBetween(robot.pose.headingDegrees, goal.headingDegrees)) * 0.12;
      if (!best || cost < best.cost) best = { task: { kind: 'pick up', ball, goal }, cost };
    }
    return best?.task ?? null;
  }

  /** Where to stand so this ball is in the intake, or null if the robot does not fit there. */
  private approach(robot: SimRobot, ball: Ball): RobotPose | null {
    const { intakeSide, intakeReach, intakeWidth, length, width } = robot.values;
    const half = (intakeSide < 2 ? length : width) / 2;
    const wide = (intakeSide < 2 ? width : length) / 2;
    const [x, y] = ball.position;
    const pose = robot.pose;
    const into = Math.min(1.3, intakeReach / 2);
    const flower = flowerAt([x, y]);
    const direct = Math.atan2(y - pose.y, x - pose.x);
    const square = Math.round(direct / (Math.PI / 2)) * (Math.PI / 2);
    const directions = flower >= 0 ? [rad(180 + FLOWERS[flower]!.turns * 90)]
      : [direct, square, square + Math.PI / 2, square - Math.PI / 2, square + Math.PI];
    let best: { goal: RobotPose; cost: number } | null = null;
    for (const [i, a] of directions.entries()) {
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const limit = FIELD.insideHalf - 0.4;
      // Stop at the wall, even when the ball is closer to it than the robot's middle can get.
      const reachX = Math.abs(cos) * half + Math.abs(sin) * wide;
      const reachY = Math.abs(sin) * half + Math.abs(cos) * wide;
      const back = half + (flower >= 0 ? FLOWER.frontEdge + 0.1 : into);
      const cx = clamp(x - cos * back, limit - reachX);
      const cy = clamp(y - sin * back, limit - reachY);
      const out = (x - cx) * cos + (y - cy) * sin - half;
      const across = Math.abs((y - cy) * cos - (x - cx) * sin);
      if (out < 0 || out > intakeReach || across > intakeWidth / 2 - 0.8) continue;
      const goal = { x: cx, y: cy, headingDegrees: deg(a) - INTAKE_ANGLE[intakeSide]! };
      if (flower < 0 && !this.fits(robot, goal)) continue;
      const cost = Math.hypot(cx - pose.x, cy - pose.y) + i * 2;
      if (!best || cost < best.cost) best = { goal, cost };
    }
    return best?.goal ?? null;
  }

  // ---- where to launch from

  private bestSpot(robot: SimRobot, match: Situation, ownSide: boolean): Task | null {
    const { up, tipping } = match.sim.game.hives[robot.alliance];
    if (tipping !== null) return null;
    const next = robot.held[0]!;
    const key = `${up}/${next.kind === 'pollen'}`;
    if (!this.spots.has(key)) this.spots.set(key, this.findSpots(robot, up));
    const others = match.sim.robots.filter((r) => r !== robot);
    let best: { goal: RobotPose; cost: number } | null = null;
    for (const goal of this.spots.get(key)!) {
      if (this.avoid.has(spotName(goal)) || (ownSide && side(robot.alliance) * goal.x < 11)) continue;
      let cost = distance(robot.pose, goal);
      for (const r of others) if (distance(r.pose, goal) < 21) cost += r.alliance === robot.alliance ? 60 : 30;
      if (!best || cost < best.cost) best = { goal, cost };
    }
    return best && { kind: 'launch', goal: best.goal, up };
  }

  /** Every place this robot can score from, with a little room for error. */
  private findSpots(robot: SimRobot, up: 'audience' | 'scoring'): RobotPose[] {
    const [ox, oy] = raisedOpening(robot.alliance, up);
    const out = up === 'scoring' ? 1 : -1;
    const good = (pose: RobotPose) => robot.mechanisms.preview(pose, [0, 0])?.onTarget === true;
    const spots: RobotPose[] = [];
    for (let away = 22; away <= 70; away += 3) {
      for (let angle = -60; angle <= 60; angle += 12) {
        const x = ox + away * Math.sin(rad(angle));
        const y = oy + out * away * Math.cos(rad(angle));
        const pose = { x, y, headingDegrees: deg(Math.atan2(oy - y, ox - x)) };
        if (!this.fits(robot, pose) || !good(pose)) continue;
        const cos = Math.cos(rad(pose.headingDegrees));
        const sin = Math.sin(rad(pose.headingDegrees));
        const close = [-2, 2].every((d) => good({ ...pose, x: x + d * cos, y: y + d * sin }) && good({ ...pose, headingDegrees: pose.headingDegrees + d }));
        if (close) spots.push(pose);
      }
    }
    return spots;
  }

  private aimed(robot: SimRobot, match: Situation, spot: RobotPose): RobotPose {
    const [ox, oy] = raisedOpening(robot.alliance, match.sim.game.hives[robot.alliance].up);
    return { ...spot, headingDegrees: deg(Math.atan2(oy - spot.y, ox - spot.x)) + this.aimOffset };
  }

  // ---- flowers

  private bestFlower(robot: SimRobot, match: Situation): Task | null {
    const hasNectar = robot.held.some((b) => b.kind !== 'pollen');
    if (!robot.held.length) return null;
    const { length, placeReach, placeHeight } = robot.values;
    if (placeHeight < FLOWER.topHeight) return null;
    let best: { task: Task; worth: number } | null = null;
    this.flowers(match).forEach((balls, flower) => {
      if (this.avoid.has(FLOWERS[flower]!.id) || this.isFull(match, flower)) return;
      const { owner, bottom } = readFlower(balls);
      const mine = owner === robot.alliance;
      if (!hasNectar && !mine) return;
      const points = mine ? 2 : (balls.length + 1) * 2 + (owner ? balls.length * 2 : 0) + (bottom ? 0 : 5);
      const { turns } = FLOWERS[flower]!;
      const [fx, fy] = flowerCenter(turns);
      const inward = rad(turns * 90);
      const back = length / 2 + placeReach;
      const goal = { x: fx + back * Math.cos(inward), y: fy + back * Math.sin(inward), headingDegrees: 180 + turns * 90 };
      const seconds = distance(robot.pose, goal) / (this.ability.speed * robot.values.topSpeed * 0.7) + 1.5;
      if (seconds > match.clock.left) return;
      const partner = match.sim.robots.find((r) => r !== robot && distance(r.pose, goal) < 20);
      const worth = points / seconds - (partner ? 3 : 0);
      if (worth > (best?.worth ?? (hasNectar ? 0 : 1.5))) best = { task: { kind: 'place', flower, goal }, worth };
    });
    return (best as { task: Task } | null)?.task ?? null;
  }

  private flowers(match: Situation) {
    return readFlowers(match.sim.world.balls.all.filter((b) => b.state === 'free'));
  }

  private isFull(match: Situation, flower: number): boolean {
    return match.sim.world.balls.all.some((b) => b.state === 'free' && b.position[2] + b.radius > FLOWER.topHeight - 0.5 && inFlower(b, flower));
  }

  private nectarAround(robot: SimRobot, match: Situation): boolean {
    const claimed = this.claims(robot, match);
    return match.sim.world.balls.all.some((b) => b.kind === `nectar-${robot.alliance}` && b.state === 'free' && b.position[2] < b.radius + 1
      && !flowerNear(b) && !claimed.has(b) && !this.avoid.has(b));
  }

  // ---- parking

  /** Where to park, once it is time to go there. */
  private parkTime(robot: SimRobot, match: Situation): RobotPose | null {
    const { phase, phaseLeft } = match.clock;
    if (phase === 'auto' ? !this.ability.parksInAuto : phase !== 'teleop') return null;
    if (phaseLeft > 15) return null;
    const goal = parkingSpot(robot);
    const [x, y] = [robot.pose.x, robot.pose.y];
    const path = route([x, y], [goal.x, goal.y], this.blocks.map((b) => grow(b, CLEAR)), FIELD.insideHalf - 9);
    let length = 0;
    path.forEach((p, i) => { const from = i ? path[i - 1]! : [x, y] as const; length += Math.hypot(p[0] - from[0], p[1] - from[1]); });
    const seconds = length / (this.ability.speed * robot.values.topSpeed * 0.6) + 2.2;
    return phaseLeft < seconds ? goal : null;
  }

  // ---- getting around

  private routeTo(robot: SimRobot, match: Situation, goal: RobotPose): Vec2[] {
    const { x, y } = robot.pose;
    const boxes = this.blocks.map((b) => grow(b, CLEAR));
    for (const r of match.sim.robots) {
      if (r === robot) continue;
      const p = r.pose;
      boxes.push({ x0: p.x - ROBOT_CLEAR, x1: p.x + ROBOT_CLEAR, y0: p.y - ROBOT_CLEAR, y1: p.y + ROBOT_CLEAR });
    }
    return route([x, y], [goal.x, goal.y], boxes, FIELD.insideHalf - 9.5);
  }

  private fits(robot: SimRobot, pose: RobotPose): boolean {
    const shape = corners(pose, robot.chassis.size);
    return shape.every(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < FIELD.insideHalf - 0.3)
      && this.obstaclesFor(robot).every((b) => gap(shape, boxCorners(b)) > 0.8);
  }

  private obstaclesFor(robot: SimRobot): readonly Box[] {
    return this.blocks.length ? this.blocks : (this.blocks = obstacles(robot.height));
  }

  private claims(robot: SimRobot, match: Situation): ReadonlySet<Ball> {
    const claimed = new Set<Ball>();
    match.sim.robots.forEach((r, i) => {
      const driver = match.drivers[i];
      if (r !== robot && r.alliance === robot.alliance && driver instanceof ComputerDriver && driver.task?.kind === 'pick up') claimed.add(driver.task.ball);
    });
    return claimed;
  }

  private isStuck(robot: SimRobot, match: Situation): boolean {
    const { x, y } = robot.pose;
    const { time } = match.clock;
    if (match.fouls.pinning(robot) > 1.5) {
      this.lastSeen = { x, y, time };
      return true;
    }
    const resting = !this.task || this.task.kind === 'wait' || distance(robot.pose, this.task.goal) < 2.5;
    if (resting || Math.hypot(x - this.lastSeen.x, y - this.lastSeen.y) > 1.5 || time < this.lastSeen.time) {
      this.lastSeen = { x, y, time };
      return false;
    }
    if (time - this.lastSeen.time < 1.2) return false;
    this.lastSeen = { x, y, time };
    return true;
  }
}

/** Partly in the loading zone is enough (M 10.5.4). Each robot of an alliance has its own half. */
export function parkingSpot(robot: SimRobot): RobotPose {
  const zone = loadingZone(robot.alliance);
  const s = side(robot.alliance);
  const inner = s < 0 ? zone.x1 : zone.x0;
  const middle = (zone.y0 + zone.y1) / 2;
  const half = robot.values.length / 2;
  return {
    x: inner - s * (half - 5),
    y: middle + (robot.station === 1 ? 1 : -1) * s * 10,
    headingDegrees: Math.round(robot.pose.headingDegrees / 90) * 90,
  };
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
const spotName = ({ x, y }: RobotPose) => `${x.toFixed(0)},${y.toFixed(0)}`;

function flowerAt([x, y]: Vec2): number {
  return FLOWERS.findIndex(({ turns }) => {
    const [fx, fy] = flowerCenter(turns);
    return Math.hypot(x - fx, y - fy) < 2.6;
  });
}
const flowerNear = (b: Ball) => flowerAt([b.position[0], b.position[1]]) >= 0;
