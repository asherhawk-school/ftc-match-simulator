/**
 * Turns what happened in a match into points. M 10.5 and table 10-2.
 * It knows nothing about positions: biobuzz.referee.ts decides what counts.
 */
import { ALLIANCES, POINTS } from './biobuzz';
import type { Alliance, BallKind } from './types';

export interface AllianceRecord {
  /** Robots, 0 to 2. */
  leftWall: number;
  parkedAfterAuto: number;
  parkedAtEnd: number;
  tips: number;
  /** Balls of any color left in this alliance's raised cell. */
  cellBalls: number;
  /** Balls of any color in this alliance's garden. */
  gardenBalls: number;
  /** Fouls this alliance committed. The points go to the other one. */
  minorFouls: number;
  majorFouls: number;
}

export interface MatchRecord {
  red: AllianceRecord;
  blue: AllianceRecord;
  /** For each flower, the balls that count in it, from bottom to top. */
  flowers: readonly (readonly BallKind[])[];
}

export const LINES = {
  leave: 'Left the wall',
  parkAuto: 'Parked after auto',
  tips: 'Hive tips',
  cell: 'Balls in raised cell',
  flowers: 'Balls in owned flowers',
  bottomNectar: 'Bottom nectar',
  garden: 'Balls in garden',
  parkEnd: 'Parked at the end',
  fouls: "Opponent's fouls",
} as const;
export type LineId = keyof typeof LINES;

export interface ScoreLine {
  id: LineId;
  count: number;
  points: number;
}
export interface AllianceScore {
  lines: readonly ScoreLine[];
  total: number;
}

export const NOTHING: AllianceRecord = {
  leftWall: 0, parkedAfterAuto: 0, parkedAtEnd: 0, tips: 0, cellBalls: 0, gardenBalls: 0, minorFouls: 0, majorFouls: 0,
};

const colorOf = (ball: BallKind | undefined): Alliance | null =>
  (ball === 'nectar-red' ? 'red' : ball === 'nectar-blue' ? 'blue' : null);

/** M 10.5.2: the highest nectar owns the flower and the lowest earns the bonus. No nectar, no owner. */
export function readFlower(balls: readonly BallKind[]): { owner: Alliance | null; bottom: Alliance | null } {
  const nectar = balls.map(colorOf).filter((c) => c !== null);
  return { owner: nectar.at(-1) ?? null, bottom: nectar[0] ?? null };
}

export function scoreMatch(record: MatchRecord): Record<Alliance, AllianceScore> {
  const flowers = record.flowers.map((balls) => ({ count: balls.length, ...readFlower(balls) }));
  const score = (a: Alliance): AllianceScore => {
    const mine = record[a];
    const theirs = record[a === 'red' ? 'blue' : 'red'];
    const owned = flowers.filter((f) => f.owner === a).reduce((sum, f) => sum + f.count, 0);
    const bottoms = flowers.filter((f) => f.bottom === a).length;
    const line = (id: LineId, count: number, each: number): ScoreLine => ({ id, count, points: count * each });
    const lines = [
      line('leave', mine.leftWall, POINTS.leaveAuto),
      line('parkAuto', mine.parkedAfterAuto, POINTS.parkAuto),
      line('tips', mine.tips, POINTS.hiveTip),
      line('cell', mine.cellBalls, POINTS.ballInUpwardCell),
      line('flowers', owned, POINTS.ballInOwnedFlower),
      line('bottomNectar', bottoms, POINTS.bottomNectarBonus),
      line('garden', mine.gardenBalls, POINTS.ballInGarden),
      line('parkEnd', mine.parkedAtEnd, POINTS.parkTeleop),
      {
        id: 'fouls' as const,
        count: theirs.minorFouls + theirs.majorFouls,
        points: theirs.minorFouls * POINTS.minorFoul + theirs.majorFouls * POINTS.majorFoul,
      },
    ];
    return { lines, total: lines.reduce((sum, l) => sum + l.points, 0) };
  };
  return Object.fromEntries(ALLIANCES.map((a) => [a, score(a)])) as Record<Alliance, AllianceScore>;
}
