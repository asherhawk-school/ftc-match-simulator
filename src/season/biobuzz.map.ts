import { FIELD, FLOWER, flowerCenter, FLOWERS, garden, HIVE, HIVE_LOCAL, HIVE_START, hiveTilt, loadingZone, obstacles } from './biobuzz';
import { fromHive } from './biobuzz.referee';
import type { Alliance, Vec2 } from './types';

export interface MapShape {
  points: readonly Vec2[];
  fill?: string;
  line?: string;
  dashed?: true;
}

const RED = '#c8202b';
const BLUE = '#1d3fc4';
const box = ({ x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** The field from above, for the path editor. Drawn in this order. */
export function fieldMap(): MapShape[] {
  const half = FIELD.insideHalf;
  const tile = (2 * half) / 6;
  const shapes: MapShape[] = [{ points: box({ x0: -half, x1: half, y0: -half, y1: half }), fill: '#e9ebec' }];
  for (let i = 1; i < 6; i++) {
    const at = -half + i * tile;
    shapes.push({ points: [[at, -half], [at, half]], line: '#cfd3d6' }, { points: [[-half, at], [half, at]], line: '#cfd3d6' });
  }
  for (const [a, color] of [['red', RED], ['blue', BLUE]] as const) {
    shapes.push({ points: box(loadingZone(a)), line: color, fill: `${color}1f` }, { points: box(garden(a)), line: color, fill: `${color}1f` });
    // The raised cell is filled in. The lowered one is dashed.
    shapes.push({ points: cell(a, true), line: color, fill: `${color}26` }, { points: cell(a, false), line: color, dashed: true });
  }
  const feet = obstacles(4).slice(0, 2);
  for (const foot of feet) shapes.push({ points: box(foot), fill: '#6d747b' });
  for (const { turns } of FLOWERS) {
    const [x, y] = flowerCenter(turns);
    const circle = Array.from({ length: 24 }, (_, i): Vec2 => [x + FLOWER.halfWidth * Math.cos((i * Math.PI) / 12), y + FLOWER.halfWidth * Math.sin((i * Math.PI) / 12)]);
    shapes.push({ points: circle, fill: '#3f9a3d' });
  }
  shapes.push({ points: box({ x0: -half, x1: half, y0: -half, y1: half }), line: '#3c4147' });
  return shapes;
}

/** A cell of a hive from above, as it is at the start of the match. */
function cell(a: Alliance, raised: boolean): Vec2[] {
  const up = HIVE_START[a];
  const end = (up === 'scoring') === raised ? 1 : -1;
  const wide = HIVE.openingWidth / 2;
  const near = HIVE.gapBetweenCells / 2;
  return ([[-wide, near], [wide, near], [wide, HIVE_LOCAL.outer], [-wide, HIVE_LOCAL.outer]] as const).map(([x, y]) => {
    const [fx, fy] = fromHive([x, end * y, HIVE_LOCAL.floor], a, hiveTilt(up));
    return [fx, fy];
  });
}
