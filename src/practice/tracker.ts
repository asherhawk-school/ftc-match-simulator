import type { Simulation } from '../drive/simulation';
import type { SimRobot } from '../drive/robot';
import type { Ball } from '../physics/balls';

/** One trip: from picking up the first ball to picking up the first ball of the next load. Times in seconds. */
export interface Cycle {
  /** From the first ball to the last one. */
  collect: number;
  /** From the last ball to the first shot. */
  aim: number;
  /** From the first shot to the last. */
  launch: number;
  /** From the last shot to the next ball. */
  back: number;
  balls: number;
}
export const cycleTime = ({ collect, aim, launch, back }: Cycle): number => collect + aim + launch + back;

/** A shot that has not landed in the raised cell after this long missed. */
const LONGEST_FLIGHT = 3;

/** Watches one robot and writes down its trips and shots. Works in drills and in matches. */
export class Tracker {
  readonly cycles: Cycle[] = [];
  shots = 0;
  hits = 0;
  private time = 0;
  private held: readonly Ball[];
  private readonly flying = new Map<Ball, number>();
  private firstPick: number | null = null;
  private lastPick = 0;
  private firstShot: number | null = null;
  private lastShot = 0;
  private balls = 0;

  constructor(private readonly sim: Simulation, private readonly robot: SimRobot) {
    this.held = [...robot.held];
    // It may start with balls on board. Those count as picked up right away.
    if (this.held.length) this.firstPick = 0;
  }

  /** Shots that have landed or missed. */
  get judged(): number {
    return this.shots - this.flying.size;
  }

  /** Call after every physics step. */
  step(seconds: number): void {
    this.time += seconds;
    const now = this.robot.held;
    const { time } = this;
    if (now.length !== this.held.length || now.some((b, i) => b !== this.held[i])) {
      if (now.some((b) => !this.held.includes(b))) this.pickedUp(time);
      for (const ball of this.held) if (!now.includes(ball) && this.robot.orders.launch) this.launched(ball, time);
      this.held = [...now];
    }
    for (const [ball, at] of this.flying) {
      if (this.sim.game.isInRaisedCell(ball, this.robot.alliance)) {
        this.hits += 1;
        this.flying.delete(ball);
      } else if (time - at > LONGEST_FLIGHT || ball.state !== 'free') this.flying.delete(ball);
    }
  }

  private pickedUp(time: number): void {
    if (this.firstPick !== null && this.firstShot !== null) {
      this.cycles.push({
        collect: this.lastPick - this.firstPick, aim: this.firstShot - this.lastPick,
        launch: this.lastShot - this.firstShot, back: time - this.lastShot, balls: this.balls,
      });
      this.firstPick = null;
      this.firstShot = null;
      this.balls = 0;
    }
    this.firstPick ??= time;
    this.lastPick = time;
  }

  private launched(ball: Ball, time: number): void {
    this.shots += 1;
    this.balls += 1;
    this.flying.set(ball, time);
    this.firstPick ??= time;
    if (this.firstShot === null) {
      this.firstShot = time;
      this.lastPick = Math.min(this.lastPick, time);
    }
    this.lastShot = time;
  }
}
