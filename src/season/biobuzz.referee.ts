/**
 * Decides what counts from where things are. Pure geometry, in inches, with the
 * rule behind each answer. biobuzz.scoring.ts turns the answers into points.
 */
import { FLOWER, flowerCenter, FLOWERS, FIELD, FRAME, garden, HIVE, HIVE_LOCAL, HIVE_TIP_LOADS, hiveTilt, loadingZone, side, type Bounds } from './biobuzz';
import type { Alliance, BallKind, RobotPose, Vec2, Vec3 } from './types';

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

export interface Footprint {
  length: number;
  width: number;
}

function corners({ x, y, headingDegrees }: RobotPose, { length, width }: Footprint): Vec2[] {
  const cos = Math.cos(rad(headingDegrees));
  const sin = Math.sin(rad(headingDegrees));
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([f, l]) => {
    const forward = (f! * length) / 2;
    const left = (l! * width) / 2;
    return [x + forward * cos - left * sin, y + forward * sin + left * cos];
  });
}

/** M 10.5.4, LEAVE. */
export function touchesWall(pose: RobotPose, size: Footprint): boolean {
  return corners(pose, size).some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) >= FIELD.insideHalf - WALL_GAP);
}

/** M 10.5.4, PARK, and figure 10-7: any part of the robot is over its own loading zone. */
export function isParked(pose: RobotPose, size: Footprint, alliance: Alliance): boolean {
  return overlaps(corners(pose, size), loadingZone(alliance));
}

/** Two flat shapes overlap unless some side of one has the whole other shape beyond it. */
function overlaps(robot: readonly Vec2[], { x0, x1, y0, y1 }: Bounds): boolean {
  const zone: Vec2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const [a, b, , d] = robot as [Vec2, Vec2, Vec2, Vec2];
  const axes: Vec2[] = [[1, 0], [0, 1], [b[0] - a[0], b[1] - a[1]], [d[0] - a[0], d[1] - a[1]]];
  return axes.every(([ax, ay]) => {
    const spread = (shape: readonly Vec2[]) => shape.map(([x, y]) => x * ax + y * ay);
    const r = spread(robot);
    const z = spread(zone);
    return Math.max(...r) > Math.min(...z) && Math.max(...z) > Math.min(...r);
  });
}
