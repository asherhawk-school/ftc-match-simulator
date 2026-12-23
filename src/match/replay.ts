import { turnBetween } from '../drive/angles';
import type { Frame, Simulation } from '../drive/simulation';
import type { Vec3 } from '../season/types';

/** Recorded moments per second. The screen fills in what happened between them. */
const RATE = 30;
const PER_ROBOT = 4;

/** Everything that moved in a match, so it can be watched again. About 2 MB for a full match. */
export class Recording {
  readonly times: number[] = [];
  readonly scores: { at: number; red: number; blue: number }[] = [];
  private readonly frames: Float32Array[] = [];
  private wait = 0;

  constructor(private readonly robots: number) {}

  get length(): number {
    return this.times.at(-1) ?? 0;
  }

  /** Call after every step. Keeps one moment out of every few. */
  step(seconds: number, at: number, sim: Simulation): void {
    this.wait -= seconds;
    if (this.wait > 0) return;
    this.wait += 1 / RATE;
    const { robots, balls, hives } = sim.frame;
    const data = new Float32Array(robots.length * PER_ROBOT + 2 + balls.length * 3);
    robots.forEach(({ pose, aim }, i) => data.set([pose.x, pose.y, pose.headingDegrees, aim], i * PER_ROBOT));
    data.set([hives.red, hives.blue], robots.length * PER_ROBOT);
    balls.forEach((b, i) => data.set(b, robots.length * PER_ROBOT + 2 + i * 3));
    this.frames.push(data);
    this.times.push(at);
  }

  /** What to draw at a time, between the two closest moments. */
  at(time: number): Frame {
    let low = 0;
    let high = this.times.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (this.times[middle]! <= time) low = middle;
      else high = middle;
    }
    const a = this.frames[low]!;
    const b = this.frames[high]!;
    const span = this.times[high]! - this.times[low]!;
    const share = span > 0 ? Math.max(0, Math.min(1, (time - this.times[low]!) / span)) : 0;
    const mix = (i: number) => a[i]! + (b[i]! - a[i]!) * share;
    const base = this.robots * PER_ROBOT;
    return {
      robots: Array.from({ length: this.robots }, (_, i) => {
        const at0 = i * PER_ROBOT;
        const aim = turnBetween((a[at0 + 3]! * 180) / Math.PI, (b[at0 + 3]! * 180) / Math.PI);
        return {
          pose: { x: mix(at0), y: mix(at0 + 1), headingDegrees: a[at0 + 2]! + turnBetween(a[at0 + 2]!, b[at0 + 2]!) * share },
          aim: a[at0 + 3]! + (aim * share * Math.PI) / 180,
        };
      }),
      hives: { red: mix(base), blue: mix(base + 1) },
      balls: Array.from({ length: (a.length - base - 2) / 3 }, (_, i): Vec3 => {
        const at0 = base + 2 + i * 3;
        // A ball that jumped was handed over, not thrown. Do not draw it flying across the field.
        const jump = Math.hypot(b[at0]! - a[at0]!, b[at0 + 1]! - a[at0 + 1]!, b[at0 + 2]! - a[at0 + 2]!) > 20;
        return jump ? [a[at0]!, a[at0 + 1]!, a[at0 + 2]!] : [mix(at0), mix(at0 + 1), mix(at0 + 2)];
      }),
    };
  }

  scoreAt(time: number): { red: number; blue: number } {
    return this.scores.findLast((s) => s.at <= time) ?? { red: 0, blue: 0 };
  }
}
