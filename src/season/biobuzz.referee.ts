/**
 * Decides what counts from where things are. Pure geometry, in inches, with the
 * rule behind each answer. biobuzz.scoring.ts turns the answers into points.
 */
import { FLOWER, flowerCenter, FLOWERS, FIELD, FRAME, garden, HIVE, HIVE_LOCAL, HIVE_TIP_LOADS, hiveTilt, loadingZone, side } from './biobuzz';
import { boxCorners, corners, gap, type Size } from '../drive/shapes';
import type { Alliance, BallKind, RobotPose, Vec3 } from './types';

export interface SeenBall {
  kind: BallKind;
  radius: number;
  position: Vec3;
}
export type HiveEnd = 'audience' | 'scoring';

/** Resting balls touch things without overlapping them, give or take this much. */
const TOUCH = 0.02;
/** The physics leaves a gap this small between a robot and a wall it rests against. */
const WALL_GAP = 0.1;

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const outside = (v: number, low: number, high: number) => Math.max(low - v, 0, v - high);

/** M 10.5.3 and figure 10-6: part of the ball is over the garden, seen from above. */
export function inGarden({ position: [x, y], radius }: SeenBall, alliance: Alliance): boolean {
  const g = garden(alliance);
  return Math.hypot(outside(x, g.x0, g.x1), outside(y, g.y0, g.y1)) < radius - TOUCH;
}

/** M 10.5.2 and figure 10-5: part of the ball is between the top ring and the middle ring. */
export const FLOWER_VOLUME = {
  bottom: FLOWER.lowerRingThickness + FLOWER.retrievalHeight,
  top: FLOWER.topHeight,
  radius: FLOWER.topOpening / 2,
} as const;

export function inFlower({ position: [x, y, z], radius }: SeenBall, flower: number): boolean {
  const [cx, cy] = flowerCenter(FLOWERS[flower]!.turns);
  const across = Math.max(0, Math.hypot(x - cx, y - cy) - FLOWER_VOLUME.radius);
  return Math.hypot(across, outside(z, FLOWER_VOLUME.bottom, FLOWER_VOLUME.top)) < radius - TOUCH;
}

/** The balls that count in each flower, from bottom to top. */
export function readFlowers(balls: readonly SeenBall[]): BallKind[][] {
  return FLOWERS.map((_, i) => balls
    .filter((b) => inFlower(b, i))
    .sort((a, b) => a.position[2] - b.position[2])
    .map((b) => b.kind));
}

/** A field point in the hive's own frame, where y runs along the arm. See HIVE_LOCAL. */
export function toHive([x, y, z]: Vec3, alliance: Alliance, tiltDegrees: number): Vec3 {
  const up = z - FRAME.pivotHeight;
  const cos = Math.cos(rad(tiltDegrees));
  const sin = Math.sin(rad(tiltDegrees));
  return [x - (side(alliance) * HIVE.centerToCenter) / 2, y * cos + up * sin, up * cos - y * sin];
}

export function fromHive([x, y, z]: Vec3, alliance: Alliance, tiltDegrees: number): Vec3 {
  const cos = Math.cos(rad(tiltDegrees));
  const sin = Math.sin(rad(tiltDegrees));
  return [x + (side(alliance) * HIVE.centerToCenter) / 2, y * cos - z * sin, y * sin + z * cos + FRAME.pivotHeight];
}

/** Height of the cell's roof above its floor. It peaks in the middle. M figure 9-11. */
const roof = (x: number) => HIVE.openingHeight - (HIVE.openingHeight - HIVE.shoulderHeight) * Math.min(1, Math.abs(x) / (HIVE.openingWidth / 2));

/** Whether a point is within the shape of a cell's opening, `margin` away from its edges. */
export function withinOpening(x: number, z: number, margin = 0): boolean {
  const up = z - HIVE_LOCAL.floor;
  return Math.abs(x) <= HIVE.openingWidth / 2 - margin && up >= margin && up <= roof(x) - margin;
}

/** M 10.5.1: the ball is in this cell. The manual gives no "partially" here, so its center has to be inside. */
export function inCell({ position }: SeenBall, alliance: Alliance, end: HiveEnd, tiltDegrees: number): boolean {
  const [x, y, z] = toHive(position, alliance, tiltDegrees);
  const along = end === 'scoring' ? y : -y;
  return along >= HIVE_LOCAL.inner && along <= HIVE_LOCAL.outer && withinOpening(x, z);
}

/** Center of the raised cell's opening. */
export function raisedOpening(alliance: Alliance, up: HiveEnd): Vec3 {
  const y = up === 'scoring' ? HIVE_LOCAL.outer : -HIVE_LOCAL.outer;
  return fromHive([0, y, HIVE_LOCAL.floor + HIVE.shoulderHeight * 0.75], alliance, hiveTilt(up));
}

/** Whether a ball touches the rim, when its center is over this point and `reach` of it is level with the opening. */
function touchesRim(x: number, z: number, reach: number): boolean {
  const up = z - HIVE_LOCAL.floor;
  const around = HIVE.ringWidth + reach;
  return !withinOpening(x, z, reach) && Math.abs(x) < HIVE.openingWidth / 2 + around && up > -around && up < roof(x) + around;
}

/** Whether a ball on this path drops into the raised cell without clipping its rim on the way in. */
export function entersCell(path: readonly Vec3[], radius: number, a: Alliance, up: HiveEnd, degrees = hiveTilt(up)): boolean {
  const s = up === 'scoring' ? 1 : -1;
  /** Across the opening, up, and out from it. */
  const at = (i: number): Vec3 => {
    const [x, y, z] = toHive(path[i]!, a, degrees);
    return [x, z, y * s - HIVE_LOCAL.outer];
  };
  for (let i = 1; i < path.length; i++) {
    let [after, before] = [at(i), at(i - 1)];
    if (before[2] < 0 || after[2] >= 0) continue;
    const share = before[2] / (before[2] - after[2]);
    if (!withinOpening(before[0] + (after[0] - before[0]) * share, before[1] + (after[1] - before[1]) * share, radius)) return false;
    // Back along the path until the whole ball is clear of the opening. A shot from the side can clip the rim here.
    for (let k = i; ; [after, before] = [before, at(k - 1)]) {
      for (let part = 0; part <= 1; part += 0.25) {
        const [x, z, out] = [0, 1, 2].map((axis) => after[axis]! + (before[axis]! - after[axis]!) * part) as [number, number, number];
        if (out >= radius) return true;
        if (out >= 0 && touchesRim(x, z, Math.sqrt(radius ** 2 - out ** 2))) return false;
      }
      if (--k < 1) return true;
    }
  }
  return false;
}

export interface TipPoint {
  /** In the same unit as the weights. */
  load: number;
  /** Why these two weights cannot both be right, or null. */
  problem: string | null;
}

/**
 * The load that tips a hive, from how field staff set it: each of HIVE_TIP_LOADS
 * tips it and one pollen fewer does not. Halfway between is as close as that gets.
 */
export function tipPoint(pollen: number, nectar: number): TipPoint {
  const loads = HIVE_TIP_LOADS.map((l) => l.pollen * pollen + l.nectar * nectar);
  const tips = Math.min(...loads);
  const holds = Math.max(...loads) - pollen;
  const ratio = nectar / pollen;
  // GUIDE 12.2 and 12.4: 3 pollen and 3 nectar weigh less than 8 pollen. 2 and 3 weigh more than 6.
  const fits = ratio > 4 / 3 && ratio < 5 / 3;
  return {
    load: holds < tips ? (holds + tips) / 2 : tips,
    problem: fits ? null
      : `These ball weights do not fit how hives are set. A nectar should weigh 1.33 to 1.67 times a pollen, and here it is ${ratio.toFixed(2)}.`,
  };
}

export type Footprint = Size;

/** M 10.5.4, LEAVE. */
export function touchesWall(pose: RobotPose, size: Footprint): boolean {
  return corners(pose, size).some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) >= FIELD.insideHalf - WALL_GAP);
}

/** M 10.5.4, PARK, and figure 10-7: any part of the robot is over its own loading zone. */
export function isParked(pose: RobotPose, size: Footprint, alliance: Alliance): boolean {
  return gap(corners(pose, size), boxCorners(loadingZone(alliance))) < 0;
}
