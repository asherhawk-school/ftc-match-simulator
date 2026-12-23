import type { DriverInput } from '../drive/controls';
import type { Frame } from '../drive/simulation';
import type { PlaceKind } from '../robot/mechanisms';
import type { AllianceScore } from '../season';
import type { Alliance } from '../season/types';

export type ModeName = 'drive' | 'match' | 'auto' | 'practice';

/** One way to use the simulator. Only one is on at a time, and it owns the field while it is. */
export interface Mode {
  /** Shown on the left, or null for nothing. */
  readonly panel: HTMLElement | null;
  enter(): void;
  leave(): void;
  /** Runs the clock and returns what to draw. `inputs` has one entry per person. */
  tick(seconds: number, inputs: readonly DriverInput[]): Frame;
  /** Whether the robots on screen are the live ones, not a recording. */
  readonly live: boolean;
  readonly status: Status;
  reset(): void;
  place(kind: PlaceKind, person: number): string | null;
  enterNectar(person: number): string | null;
  /** The robot's numbers or the alliance changed. */
  robotChanged(): void;
}

export interface Status {
  /** Only the totals are known while watching a recording. */
  score: Readonly<Record<Alliance, AllianceScore>> | Readonly<Record<Alliance, number>>;
  /** Clock and phase, or null outside matches. */
  clock: { time: string; phase: string } | null;
}
