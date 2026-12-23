import type { Season, Vec3 } from '../season/types';

export interface Measurement {
  straight: number;
  /** Along the floor, ignoring height. This is the distance a robot drives. */
  floor: number;
  dx: number;
  dy: number;
  dz: number;
}

export function measure(a: Vec3, b: Vec3): Measurement {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return { straight: Math.hypot(dx, dy, dz), floor: Math.hypot(dx, dy), dx, dy, dz };
}

/** Always two decimals, and never "-0.00". */
export function inches(value: number): string {
  const text = value.toFixed(2);
  return text === '-0.00' ? '0.00' : text;
}

export function centimeters(value: number): string {
  return inches(value * 2.54);
}

/** Tile name from section 9.4, such as "A1", or null outside the walls. */
export function tileAt(season: Season, x: number, y: number): string | null {
  const { insideHalf, tilePitch, tileColumns } = season.field;
  if (Math.abs(x) > insideHalf || Math.abs(y) > insideHalf) return null;
  const half = tileColumns.length / 2;
  const index = (v: number) => Math.min(tileColumns.length - 1, Math.max(0, Math.floor(v / tilePitch + half)));
  return `${tileColumns[index(x)]}${index(y) + 1}`;
}

export interface SnapCandidate<T> {
  value: T;
  /** Pixels on the screen. */
  screen: readonly [number, number];
}

/** The candidate closest to the pointer, if any is within reach. */
export function nearestOnScreen<T>(candidates: readonly SnapCandidate<T>[], pointer: readonly [number, number], reach: number): T | null {
  let best: T | null = null;
  let bestDistance = reach;
  for (const { value, screen } of candidates) {
    const d = Math.hypot(screen[0] - pointer[0], screen[1] - pointer[1]);
    if (d <= bestDistance) {
      best = value;
      bestDistance = d;
    }
  }
  return best;
}
