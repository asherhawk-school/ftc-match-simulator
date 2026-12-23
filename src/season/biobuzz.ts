/**
 * BIOBUZZ, 2026-2027.
 *
 * Every number is in inches or degrees. Each one names where it came from:
 *   M 9.x    Competition Manual section 9, ARENA (Team Update 06)
 *   M 10.x   Competition Manual section 10, Game Details (Team Update 14)
 *   M 11 / R / G  Rules in sections 11 and 12
 *   CHECK    Field Acceptance Checklist, revision 26-27.3
 *   GUIDE    Event Field Setup Guide, V1.0
 *   CAD      Official BIOBUZZ Playing Field model. M 9.1 calls it "the official
 *            representation" of the field.
 *   LOOKS    Not published. Only affects how the part looks. Do not rely on it.
 *
 * Read on December 22, 2026.
 */
import { circle, roundCorners } from './outline';
import type { Alliance, FieldElement, Landmark, Part, Season, Vec2, Vec3 } from './types';

// ---------------------------------------------------------------- measurements

export const FIELD = {
  /**
   * CAD: the tiles end 70.585 from center, so the inside is 141.17 across.
   * M 9.2 says "approximately 144 in. by 144 in.", which is close to the
   * OUTSIDE of the walls. Agreed to keep the CAD size: QUESTIONS.md, question 1.
   */
  insideHalf: 70.585,
  outsideHalf: 71.61, // CAD: outer edge of the wall rail
  wallTop: 11.64, // CAD: top of the wall rail above the tiles
  tilePitch: 23.5, // CAD: seam to seam. M 9.2 says tiles are about 24, which includes the tabs
  tileThickness: 0.59, // M 9.2
  tileColumns: 'ABCDEF', // M 9.4, figure 9-5
  /** M 9.2: the manual's own rounded figure, kept for comparison. */
  manualInside: 144,
} as const;

export const TAPE = {
  width: 1, // M 9.3 allows 1 or 2
  thickness: 0.01, // CAD
  /** Red loading zone. Blue is the same, turned half way around the field. */
  loadingZone: {
    xOuter: 70.101, // CAD
    xInner: 59.101, // CAD. M 9.3: 11 deep
    yNear: 23.907, // CAD, seam 4 side. M 9.3: about 23 wide
    yFar: 46.599, // CAD, seam 5 side
  },
  garden: {
    alongOuter: 70.101, // CAD. M 9.3: about 23 long
    alongInner: 47.409, // CAD
    wallSide: 70.101, // CAD. M 9.3: 2 wide
    fieldSide: 68.101, // CAD
  },
  allianceArea: {
    xOuter: 125.65, // CAD. M 9.3: 54 deep
    yOuter: 48.418, // CAD: tape inner edge at 47.418 plus 1 of tape. M 9.3: about 97 wide
  },
} as const;

export const FRAME = {
  width: 49.46, // M 9.6.1
  depth: 38.95, // M 9.6.1
  pivotHeight: 43.95, // M 9.6.1
  barSize: 1, // LOOKS
} as const;

export const HIVE = {
  centerToCenter: 25.5, // M 9.6.2, figure 9-10
  tiltDegrees: 30, // M 9.6.2, figure 9-10
  length: 42.91, // M 9.6.2, figure 9-9
  gapBetweenCells: 18.84, // M 9.6.2, figure 9-9
  cellDepth: 12.04, // M 9.6.2, figure 9-9
  openingWidth: 20, // M 9.6.2, figure 9-11
  openingHeight: 14, // M 9.6.2, figure 9-11
  shoulderHeight: 7.61, // M 9.6.2, figure 9-11
  openingBottom: 53.5, // M figure 9-10. CHECK 1.13 allows 0.5 either way
  openingTop: 65.6, // M figure 9-10
  lowestPoint: 30.6, // M figure 9-10, corrected by Team Update 01
  ringWidth: 0.5, // LOOKS
  ringDepth: 1, // LOOKS
} as const;

export const FLOWER = {
  /** Center of the flower at the left wall. The other three are quarter turns of it. */
  fromCenter: 68.06, // CAD: front edge at 65.662 plus 2.40
  alongWall: 23.39, // CAD. GUIDE 10.1: at the wall joints
  topHeight: 21.5, // M 9.7. CHECK 1.7 allows 0.25 either way
  topOpening: 4.0, // M 9.7, figure 9-12
  backstopHeight: 1.25, // M 9.7
  frontEdge: 2.4, // M figure 9-12, center to field side
  backstopFace: 1.89, // M figure 9-12, center to backstop
  retrievalHeight: 3.55, // M 9.7
  retrievalDepth: 3.57, // M 9.7
  lowerRingThickness: 0.43, // M figure 9-12. The text of M 9.7 rounds it to 0.4
  lowerRingOpening: 2.79, // M 9.7
  /**
   * Scaled from M figure 10-5, where nectar rests in this ring. G418: the flower is
   * "designed and intended" to let pollen, and not nectar, out below it.
   */
  middleRingOpening: 3.5,
  halfWidth: 2.95, // Scaled from M figure 9-12
  pipeAcross: 1.72, // Scaled from M figure 10-5. The gaps between pipes are smaller than a pollen
  pipeDeep: 1.72, // Scaled from M figure 9-12
  pipeRadius: 0.5, // Scaled from M figure 9-12
  /** The holders at both ends of each pipe. */
  socketRadius: 0.6, // Scaled from M figures 9-12 and 10-5
  lowerSocketTop: 5.3, // Scaled from M figure 9-12
  upperSocketBottom: 20.4, // Scaled from M figure 9-12
  /**
   * ASSUMPTION: pollen never jams on its way down. G418 says the flower is designed to let
   * it out at the bottom, but no source shows how the ring steers it. Invisible guides
   * between the pipes do that here, from this height down to the ring. QUESTIONS.md, question 4.
   */
  guideTop: 8,
  ringThickness: 0.35, // CAD
} as const;

export const BALL = {
  pollenDiameter: 2.8, // M 9.8
  nectarDiameter: 3.6, // M 9.8
} as const;

export const TAG = {
  size: 3.25, // M 9.9
  /** Sticker order, left to right, from the cluster center. M figure 9-15. */
  offsets: [-6.5, -2.75, 2.75, 6.5],
  /** Cell opening to the reference holes, and holes to the tag centers. M figure 9-15. */
  openingToHoles: 9.938,
  holesToCenter: 2.75,
  /** M 9.9, figure 9-17. "scoring" is the side away from the audience. */
  ids: {
    red: { scoring: [30, 31, 32, 33], audience: [34, 35, 36, 37] },
    blue: { scoring: [42, 43, 44, 45], audience: [38, 39, 40, 41] },
  },
} as const;

const TRAY = { xInner: 71.65, xOuter: 81.9, halfWidth: 7.775, top: 2.411 } as const; // CAD

// ----------------------------------------------------------------------- rules
// biobuzz.scoring.ts and biobuzz.referee.ts apply these.

export const MATCH = {
  autoSeconds: 30, // M 10.4
  transitionSeconds: 8, // M 10.4
  teleopSeconds: 120, // M 10.4
  /** Nectar may go in flowers, and all nectar may enter. G410, G426. */
  finalSeconds: 60,
} as const;

export const POINTS = {
  leaveAuto: 3, // M 10.5.5, table 10-2
  parkAuto: 5, // M 10.5.5, table 10-2
  parkTeleop: 5, // M 10.5.5, table 10-2
  hiveTip: 20, // M 10.5.5, table 10-2, same in both periods
  ballInUpwardCell: 2, // M 10.5.5, table 10-2, end of match
  ballInOwnedFlower: 2, // M 10.5.5, table 10-2
  bottomNectarBonus: 5, // M 10.5.5, table 10-2
  ballInGarden: 1, // M 10.5.5, table 10-2
  minorFoul: 5, // M 10.6, table 10-4, to the opponent
  majorFoul: 20, // M 10.6, table 10-4, to the opponent
} as const;

export const RANKING = {
  win: 3, // M 10.5.5, table 10-2
  tie: 1, // M 10.5.5, table 10-2
  /** "All other events" and regional championships. FIRST Championship is still TBA. */
  swarm: { leaveAndParkPoints: 16, rankingPoints: 1 }, // M 10.5.5, table 10-3
  pollinator1: { tips: 4, rankingPoints: 1 }, // M 10.5.5, table 10-3
  pollinator2: { tips: 7, rankingPoints: 1 }, // M 10.5.5, table 10-3
} as const;

/**
 * What it takes to tip a hive. Field staff set every hive to this before a match.
 * CHECK 2.3 to 2.6 and GUIDE 12: these loads tip it, and one pollen fewer does not.
 */
export const HIVE_TIP_LOADS = [
  { pollen: 8, nectar: 0 },
  { pollen: 3, nectar: 3 },
] as const;

export const ROBOT = {
  startSize: [18, 18, 18] as Vec3, // R102
  expandedSize: [18, 24, 29] as Vec3, // R105, the 29 is always height
  maxMotors: 8, // R503
  maxServos: 8, // R503
  maxBallsHeld: 4, // G407
  // R104: there is no weight limit
} as const;

/**
 * GUESSES about how a referee would judge something the manual leaves to them.
 * M 10.6: rules are "called as perceived by a REFEREE".
 */
export const JUDGEMENT = {
  /** G417.A: hitting the hive frame this hard counts as "ramming at high-speed", in inches per second. */
  ramSpeed: 35,
  /** G417.B: this many softer hits... */
  bumps: 3,
  /** ...within this many seconds count as ramming it "multiple times in a short time period". */
  bumpSeconds: 5,
  /** Hits softer than this are not worth a warning. */
  bumpSpeed: 12,
  /** G421: a robot that tries to move but stays slower than this, in inches per second, is held in place. */
  heldSpeed: 6,
  /** G421: how hard it has to be trying, as a share of full power. */
  tryingPower: 0.3,
} as const;

/** G421. */
export const PIN = {
  seconds: 3,
  /** The count ends once the robots are this far apart, or one has moved this far, for more than `seconds`. */
  apart: 24,
} as const;

/**
 * Ounces. The manual gives no weights (M 9.8). These are from AndyMark, who sell the
 * official balls: 0.055 lb for pollen (am-5851) and 0.091 lb for nectar (am-5852).
 * andymark.com/products/biobuzz-scoring-elements, read on December 23, 2026.
 * HIVE_TIP_LOADS only work if a nectar weighs between 4/3 and 5/3 of a pollen. This is 1.65.
 */
export const BALL_WEIGHT = { pollen: 0.88, nectar: 1.456 } as const;

/**
 * GUESSES. Not published anywhere, and not measured by us. The Robot screen can replace
 * them. See QUESTIONS.md, question 3.
 */
export const GUESSES = {
  /** How high a ball bounces after a 36 in drop onto a tile. */
  bounceHeight: 8,
  /**
   * Seconds for a hive to swing from one side to the other. Two teams timed a tip from
   * the last ball: 4.76 s (Team 14343, one test) and about 3 to 6 s (Team 38063).
   */
  tipSeconds: 4.5,
} as const;

// ---------------------------------------------------------------------- colors

const COLOR = {
  red: '#c8202b',
  blue: '#1d3fc4',
  pollen: '#f2cf1d',
  tileA: '#6d7174',
  tileB: '#65696c',
  venue: '#c9c4b8',
  rail: '#26282b',
  glass: '#dfe8ec',
  metal: '#b9bec3',
  black: '#1f2123',
  honey: '#e9a72b',
  pipe: '#3f9a3d',
  backstop: '#5b2a86',
  banner: '#f4dd77',
  sticker: '#ffffff',
  tray: '#3c3f43',
} as const;

// -------------------------------------------------------------------- elements

/** Red sits at -x and blue at +x, seen from the audience. M 9.5. */
export const side = (a: Alliance) => (a === 'red' ? -1 : 1);
const title = (a: Alliance) => (a === 'red' ? 'Red' : 'Blue');
export const ALLIANCES: readonly Alliance[] = ['red', 'blue'];

function rectangle(id: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string): Part {
  return {
    id,
    color,
    shape: { kind: 'box', size: [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)] },
    position: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  };
}

export interface Bounds { x0: number; x1: number; y0: number; y1: number }
const bounds = (xa: number, xb: number, ya: number, yb: number): Bounds => ({
  x0: Math.min(xa, xb), x1: Math.max(xa, xb), y0: Math.min(ya, yb), y1: Math.max(ya, yb),
});

/** M 9.3: the loading zone includes its tape and reaches the wall. */
export function loadingZone(a: Alliance): Bounds {
  const { xInner, yNear, yFar } = TAPE.loadingZone;
  return bounds(side(a) * FIELD.insideHalf, side(a) * xInner, -side(a) * yNear, -side(a) * yFar);
}

/** M 9.3: the garden is the outside edge of its tape. */
export function garden(a: Alliance): Bounds {
  const { alongOuter, alongInner, wallSide, fieldSide } = TAPE.garden;
  return bounds(side(a) * alongOuter, side(a) * alongInner, side(a) * wallSide, side(a) * fieldSide);
}

/** Everything a robot this tall has to steer around, as boxes on the floor. The space under the hives is open. */
export function obstacles(robotHeight: number): Bounds[] {
  const foot = FRAME.width / 2;
  // The legs lean inward, so a taller robot meets them further in.
  const lean = (foot - HIVE.centerToCenter / 2) / FRAME.pivotHeight;
  const inner = foot - FRAME.barSize - lean * robotHeight;
  const deep = FRAME.depth / 2;
  return [
    bounds(-foot, -inner, -deep, deep),
    bounds(inner, foot, -deep, deep),
    ...FLOWERS.map(({ turns }) => {
      const [x, y] = flowerCenter(turns);
      const r = FLOWER.halfWidth;
      return bounds(x - r, x + r, y - r, y + r);
    }),
  ];
}

function floor(): FieldElement {
  const parts: Part[] = [];
  const seam = 0.05; // LOOKS: gap that makes the seams visible
  for (let col = 0; col < 6; col++) {
    for (let row = 0; row < 6; row++) {
      const edge = (n: number, high: boolean) => {
        const line = (n - 3 + (high ? 1 : 0)) * FIELD.tilePitch;
        if (n === 0 && !high) return -FIELD.insideHalf;
        if (n === 5 && high) return FIELD.insideHalf;
        return line + (high ? -seam / 2 : seam / 2);
      };
      parts.push(rectangle(
        `tile-${FIELD.tileColumns[col]}${row + 1}`,
        edge(col, false), edge(col, true), edge(row, false), edge(row, true),
        -FIELD.tileThickness, 0,
        (col + row) % 2 ? COLOR.tileA : COLOR.tileB,
      ));
    }
  }
  return { id: 'floor', name: 'Tiles', parts };
}

function venue(): FieldElement {
  const z = -FIELD.tileThickness;
  return {
    id: 'venue',
    name: 'Venue floor',
    parts: [rectangle('floor', -3000, 3000, -3000, 3000, z - 0.5, z - 0.02, COLOR.venue)],
  };
}

function perimeter(): FieldElement {
  const { insideHalf: inner, outsideHalf: outer, wallTop: top } = FIELD;
  const middle = (inner + outer) / 2;
  const bottom = -FIELD.tileThickness;
  const railHeight = 1; // Scaled from CAD
  const parts: Part[] = [];
  for (const s of [-1, 1]) {
    const x = s < 0 ? 'left' : 'right';
    const y = s < 0 ? 'audience' : 'far';
    parts.push(
      rectangle(`rail-top-${x}`, s * inner, s * outer, -inner, inner, top - railHeight, top, COLOR.rail),
      rectangle(`rail-bottom-${x}`, s * inner, s * outer, -inner, inner, bottom, bottom + railHeight, COLOR.rail),
      rectangle(`rail-top-${y}`, -outer, outer, s * inner, s * outer, top - railHeight, top, COLOR.rail),
      rectangle(`rail-bottom-${y}`, -outer, outer, s * inner, s * outer, bottom, bottom + railHeight, COLOR.rail),
      {
        id: `glass-${x}`, color: COLOR.glass, opacity: 0.22,
        shape: { kind: 'sheet', corners: [[s * middle, -inner, 0.4], [s * middle, inner, 0.4], [s * middle, inner, top - 1], [s * middle, -inner, top - 1]] },
      },
      {
        id: `glass-${y}`, color: COLOR.glass, opacity: 0.22,
        shape: { kind: 'sheet', corners: [[-inner, s * middle, 0.4], [inner, s * middle, 0.4], [inner, s * middle, top - 1], [-inner, s * middle, top - 1]] },
      },
    );
    for (const t of [-1, 1]) {
      parts.push(rectangle(`post-${x}-${t}`, s * inner, s * outer, t * inner, t * outer, bottom, top, COLOR.rail));
      parts.push(rectangle(`joint-${x}-${t}`, s * inner, s * outer, t * FIELD.tilePitch - 0.5, t * FIELD.tilePitch + 0.5, bottom, top, COLOR.rail));
      parts.push(rectangle(`joint-${y}-${t}`, t * FIELD.tilePitch - 0.5, t * FIELD.tilePitch + 0.5, s * inner, s * outer, bottom, top, COLOR.rail));
    }
  }
  return { id: 'perimeter', name: 'Field wall', parts };
}

function zones(a: Alliance): FieldElement[] {
  const s = side(a);
  const color = COLOR[a];
  const t = TAPE.thickness;
  const w = TAPE.width;
  const lz = TAPE.loadingZone;
  const g = TAPE.garden;
  const area = TAPE.allianceArea;
  const ground = -FIELD.tileThickness;
  // Red is left of center and away from the audience. Blue is the half turn of that.
  return [
    {
      id: `loading-zone-${a}`,
      name: `${title(a)} loading zone`,
      parts: [
        rectangle('tape-near', s * lz.xOuter, s * lz.xInner, -s * lz.yNear, -s * (lz.yNear + w), 0, t, color),
        rectangle('tape-far', s * lz.xOuter, s * lz.xInner, -s * lz.yFar, -s * (lz.yFar - w), 0, t, color),
        rectangle('tape-front', s * lz.xInner, s * (lz.xInner + w), -s * (lz.yNear + w), -s * (lz.yFar - w), 0, t, color),
      ],
    },
    {
      id: `garden-${a}`,
      name: `${title(a)} garden`,
      parts: [rectangle('tape', s * g.alongOuter, s * g.alongInner, s * g.wallSide, s * g.fieldSide, 0, t, color)],
    },
    {
      id: `alliance-area-${a}`,
      name: `${title(a)} alliance area`,
      parts: [
        rectangle('tape-back', s * area.xOuter, s * (area.xOuter - w), -area.yOuter + w, area.yOuter - w, ground, ground + t, color),
        rectangle('tape-audience', s * area.xOuter, s * FIELD.outsideHalf, -area.yOuter, -area.yOuter + w, ground, ground + t, color),
        rectangle('tape-far', s * area.xOuter, s * FIELD.outsideHalf, area.yOuter - w, area.yOuter, ground, ground + t, color),
      ],
    },
  ];
}

function frame(): FieldElement {
  const halfW = FRAME.width / 2;
  const halfD = FRAME.depth / 2;
  const b = FRAME.barSize;
  const apexX = HIVE.centerToCenter / 2 - 0.4; // LOOKS
  const apexZ = FRAME.pivotHeight - 1.3; // LOOKS
  const parts: Part[] = [];
  for (const s of [-1, 1]) {
    const label = s < 0 ? 'red' : 'blue';
    parts.push(rectangle(`foot-${label}`, s * halfW, s * (halfW - b), -halfD, halfD, 0, 1.5, COLOR.metal));
    for (const t of [-1, 1]) {
      parts.push({
        id: `leg-${label}-${t < 0 ? 'audience' : 'far'}`, color: COLOR.metal,
        shape: { kind: 'beam', from: [s * (halfW - b / 2), t * (halfD - 0.8), 1], to: [s * apexX, t * 0.6, apexZ], width: b, height: b },
      });
    }
    parts.push({
      id: `pivot-${label}`, color: COLOR.black,
      shape: { kind: 'tube', from: [s * (apexX - 0.9), 0, FRAME.pivotHeight], to: [s * (apexX + 1.7), 0, FRAME.pivotHeight], radius: 0.45 },
    });
    parts.push(rectangle(`cradle-${label}`, s * (apexX - 0.7), s * (apexX - 0.1), -0.9, 0.9, apexZ - 1.2, FRAME.pivotHeight + 0.5, COLOR.black));
    // LOOKS: the two printed panels hang along the legs
    parts.push({
      id: `banner-${s < 0 ? 'audience' : 'far'}`, color: COLOR.banner,
      shape: { kind: 'sheet', corners: [[-11.4, s * 4.6, 35], [11.4, s * 4.6, 35], [11.4, s * 1.9, 41.2], [-11.4, s * 1.9, 41.2]] },
    });
  }
  parts.push({
    id: 'crossbar', color: COLOR.metal,
    shape: { kind: 'beam', from: [-apexX, 0, apexZ], to: [apexX, 0, apexZ], width: b, height: b },
  });
  return { id: 'hive-frame', name: 'Hive frame', solid: true, parts };
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * A hive in its own frame: the pivot is the origin, y runs along the arm and z
 * is up when the hive is level. Everything below follows from M figures 9-9 to 9-11.
 */
export const HIVE_LOCAL = (() => {
  const end = HIVE.length / 2;
  const sin = Math.sin(rad(HIVE.tiltDegrees));
  const cos = Math.cos(rad(HIVE.tiltDegrees));
  return {
    outer: end,
    inner: end - HIVE.cellDepth,
    /** Cell floor, chosen so the raised opening sits at 53.5. */
    floor: (HIVE.openingBottom - FRAME.pivotHeight - end * sin) / cos,
    /** Underside of the cell bracket, chosen so the lowest point sits at 30.6. */
    underside: (HIVE.lowestPoint - FRAME.pivotHeight + end * sin) / cos,
  };
})();

/** Which cell starts up. M 10.3.1 and GUIDE 11.1: red on the audience side, blue on the far side. */
export const HIVE_START: Record<Alliance, 'audience' | 'scoring'> = { red: 'audience', blue: 'scoring' };

export function hiveTilt(up: 'audience' | 'scoring'): number {
  return up === 'scoring' ? HIVE.tiltDegrees : -HIVE.tiltDegrees;
}

function hive(a: Alliance): FieldElement {
  const { outer, inner, floor: z0, underside } = HIVE_LOCAL;
  const halfW = HIVE.openingWidth / 2;
  const shoulder = z0 + HIVE.shoulderHeight;
  const peak = z0 + HIVE.openingHeight;
  const rw = HIVE.ringWidth;
  const color = COLOR[a];
  const panel = 0.4; // Only for collisions. Not a published thickness
  const armZ = z0 - 0.82; // Center of the square arm. Scaled from M figure 9-11
  const parts: Part[] = [];

  // LOOKS: the ring outline follows the opening, with the bracket below it
  const ringOutline = roundCorners([
    [-halfW - rw, z0 - rw], [-3.6, z0 - rw], [-0.9, underside], [0.9, underside], [3.6, z0 - rw],
    [halfW + rw, z0 - rw], [halfW + rw, shoulder + 0.3], [0, peak + rw + 0.1], [-halfW - rw, shoulder + 0.3],
  ], 0.6);
  const ringHole: Vec2[] = [[-halfW, z0], [halfW, z0], [halfW, shoulder], [0, peak], [-halfW, shoulder]];

  for (const end of ['audience', 'scoring'] as const) {
    const s = end === 'scoring' ? 1 : -1;
    // Rings stand upright, so their outline maps to x and z and they are pushed out along y.
    const ring = (name: string, yLow: number): Part => ({
      id: `${end}-${name}`, color,
      shape: { kind: 'plate', outline: ringOutline, holes: [ringHole], thickness: HIVE.ringDepth },
      position: [0, yLow + HIVE.ringDepth, 0],
      axes: [[1, 0, 0], [0, 0, 1]],
    });
    // The panels are solid on their outer side, so the inside keeps its published size.
    const skin = (name: string, corners: Vec3[], backing: Vec3, opacity = 0.2): Part => ({
      id: `${end}-${name}`, color: COLOR.glass, opacity, shape: { kind: 'sheet', corners, backing },
    });
    const front = s * outer;
    const back = s * inner;
    parts.push(
      ring('ring-opening', s > 0 ? outer - HIVE.ringDepth : -outer),
      ring('ring-back', s > 0 ? inner : -inner - HIVE.ringDepth),
      skin('floor', [[-halfW, back, z0], [halfW, back, z0], [halfW, front, z0], [-halfW, front, z0]], [0, 0, -panel], 0.3),
      skin('wall-left', [[-halfW, back, z0], [-halfW, front, z0], [-halfW, front, shoulder], [-halfW, back, shoulder]], [-panel, 0, 0]),
      skin('wall-right', [[halfW, back, z0], [halfW, front, z0], [halfW, front, shoulder], [halfW, back, shoulder]], [panel, 0, 0]),
      skin('roof-left', [[-halfW, back, shoulder], [-halfW, front, shoulder], [0, front, peak], [0, back, peak]], [0, 0, panel]),
      skin('roof-right', [[halfW, back, shoulder], [halfW, front, shoulder], [0, front, peak], [0, back, peak]], [0, 0, panel]),
      skin('back', [[-halfW, back, z0], [halfW, back, z0], [halfW, back, shoulder], [0, back, peak], [-halfW, back, shoulder]], [0, -s * panel, 0]),
      {
        id: `${end}-arm`, color: COLOR.metal,
        shape: { kind: 'beam', from: [0, s * 5, armZ], to: [0, s * outer, armZ], width: 1, height: 1 },
      },
      {
        id: `${end}-link`, color: COLOR.metal,
        shape: { kind: 'beam', from: [0, 0, 0], to: [0, s * 5.4, armZ], width: 0.5, height: 1.2 },
      },
      {
        id: `${end}-damper`, color: COLOR.black,
        shape: { kind: 'tube', from: [0, s * 3.4, -1.1], to: [0, s * 2.8, -2.7], radius: 0.25 },
      },
    );

    // The tags face down, with the bottom of the sticker toward the field center. M 9.9.
    const right: Vec3 = [-s, 0, 0];
    const up: Vec3 = [0, s, 0];
    const centerY = s * (outer - (TAG.openingToHoles - TAG.holesToCenter));
    const below = z0 - 0.03;
    parts.push({
      id: `${end}-sticker`, color: COLOR.sticker,
      shape: { kind: 'box', size: [17, 5, 0.02] }, // Scaled from M figure 9-15
      position: [0, centerY - s * 0.3, z0 - 0.015],
    });
    TAG.ids[a][end].forEach((tagId, i) => {
      parts.push({
        id: `tag-${tagId}`, color: COLOR.black,
        shape: { kind: 'tag', tagId, size: TAG.size },
        position: [right[0] * TAG.offsets[i]!, centerY, below],
        axes: [right, up],
      });
    });
  }

  // Three nectar start against the back of the raised cell, on the alliance's side. M 10.3.1.
  const start = HIVE_START[a] === 'scoring' ? 1 : -1;
  const r = BALL.nectarDiameter / 2;
  for (let i = 0; i < 3; i++) {
    parts.push({
      id: `nectar-${i + 1}`, color, scoring: `nectar-${a}`,
      shape: { kind: 'ball', radius: r },
      position: [side(a) * (halfW - r - i * 2 * r), start * (inner + r), z0 + r],
    });
  }

  return {
    id: `hive-${a}`,
    name: `${title(a)} hive`,
    position: [side(a) * (HIVE.centerToCenter / 2), 0, FRAME.pivotHeight],
    rotation: { axis: 'x', degrees: hiveTilt(HIVE_START[a]) },
    solid: 'balls', // Robots are too short to reach it. FRAME is what they hit
    moves: true,
    parts,
  };
}

/** Flowers in their own frame: +x points into the field, z is up from the tiles. */
export const FLOWERS = [
  { id: 'flower-red', name: 'Red wall flower', turns: 0 },
  { id: 'flower-audience', name: 'Audience flower', turns: 1 },
  { id: 'flower-blue', name: 'Blue wall flower', turns: 2 },
  { id: 'flower-far', name: 'Far wall flower', turns: 3 },
] as const;

/** Center of a flower on the field. */
export function flowerCenter(turns: number): Vec2 {
  const angle = rad(turns * 90);
  const { fromCenter: x, alongWall: y } = FLOWER;
  return [-x * Math.cos(angle) + y * Math.sin(angle), -x * Math.sin(angle) - y * Math.cos(angle)];
}

function flowers(): FieldElement[] {
  const f = FLOWER;
  const outline = roundCorners([
    [f.frontEdge, -1.75], [f.frontEdge, 1.75], [0.6, f.halfWidth], [-0.6, f.halfWidth],
    [-f.frontEdge, 1.75], [-f.frontEdge, -1.75], [-0.6, -f.halfWidth], [0.6, -f.halfWidth],
  ], 0.25);
  const ring = (id: string, z: number, thickness: number, opening: number, color: string): Part => ({
    id, color, position: [0, 0, z],
    shape: { kind: 'plate', outline, holes: [circle(opening / 2)], thickness },
  });
  const middle = f.lowerRingThickness + f.retrievalHeight;
  const pollen = BALL.pollenDiameter / 2;
  const postFace = f.frontEdge - f.retrievalDepth;
  const barZ = f.topHeight + f.backstopHeight - 0.08;

  return FLOWERS.map(({ id, name, turns }) => {
    const parts: Part[] = [
      ring('ring-lower', 0, f.lowerRingThickness, f.lowerRingOpening, COLOR.black),
      ring('ring-middle', middle, f.ringThickness, f.middleRingOpening, COLOR.black),
      ring('ring-top', f.topHeight - 0.45, 0.45, f.topOpening, COLOR.honey),
      // LOOKS: the bracket that rests on top of the wall
      rectangle('wall-bracket', -1.9, -3.55, -2.6, 2.6, FIELD.wallTop, FIELD.wallTop + 0.35, COLOR.black),
    ];
    for (const s of [-1, 1]) {
      parts.push(rectangle(`post-${s}`, postFace, postFace - 1, s * 1.3, s * 2.3, f.lowerRingThickness, middle, COLOR.metal));
      for (const t of [-1, 1]) {
        parts.push({
          id: `pipe-${s}-${t}`, color: COLOR.pipe,
          shape: {
            kind: 'tube', radius: f.pipeRadius,
            from: [t * f.pipeDeep, s * f.pipeAcross, middle + f.ringThickness],
            to: [t * f.pipeDeep, s * f.pipeAcross, f.topHeight - 0.45],
          },
        });
        for (const [end, low, high, color] of [
          ['lower', middle + f.ringThickness, f.lowerSocketTop, COLOR.black], ['upper', f.upperSocketBottom, f.topHeight - 0.45, COLOR.honey],
        ] as const) {
          parts.push({
            id: `socket-${end}-${s}-${t}`, color, only: 'drawn',
            shape: { kind: 'tube', radius: f.socketRadius, from: [t * f.pipeDeep, s * f.pipeAcross, low], to: [t * f.pipeDeep, s * f.pipeAcross, high] },
          });
        }
      }
      parts.push(
        {
          id: `backstop-side-${s}`, color: COLOR.backstop,
          shape: { kind: 'beam', from: [-0.6, s * 2.5, barZ], to: [-f.backstopFace - 0.2, s * 0.95, barZ], width: 0.4, height: 0.16 },
        },
        {
          id: `backstop-post-${s}`, color: COLOR.metal,
          shape: { kind: 'tube', from: [-0.6, s * 2.5, f.topHeight], to: [-0.6, s * 2.5, barZ], radius: 0.14 },
        },
      );
    }
    parts.push({
      id: 'backstop-back', color: COLOR.backstop,
      shape: { kind: 'beam', from: [-f.backstopFace - 0.2, -0.95, barZ], to: [-f.backstopFace - 0.2, 0.95, barZ], width: 0.4, height: 0.16 },
    });
    for (const [name, dx, dy] of [['front', 1, 0], ['back', -1, 0], ['left', 0, 1], ['right', 0, -1]] as const) {
      const low = f.middleRingOpening / 2;
      const high = f.pipeAcross + f.pipeRadius;
      const at = (out: number, across: number, z: number): Vec3 => [dx * out - dy * across, dy * out + dx * across, z];
      const base = middle + f.ringThickness;
      parts.push({
        id: `guide-${name}`, color: COLOR.black, only: 'solid',
        shape: { kind: 'sheet', corners: [at(low, -0.8, base), at(low, 0.8, base), at(high, 0.8, f.guideTop), at(high, -0.8, f.guideTop)], backing: [dx * 0.4, dy * 0.4, 0] },
      });
    }
    // Four pollen stacked up from the tile. M 10.3.1 and GUIDE 11.2.
    for (let i = 0; i < 4; i++) {
      parts.push({
        id: `pollen-${i + 1}`, color: COLOR.pollen, scoring: 'pollen',
        shape: { kind: 'ball', radius: pollen },
        position: [0, 0, pollen + i * 2 * pollen],
      });
    }
    return {
      id, name, parts, solid: true,
      position: [...flowerCenter(turns), 0],
      rotation: { axis: 'z', degrees: turns * 90 },
    };
  });
}

function looseBalls(a: Alliance): FieldElement[] {
  const s = side(a);
  const p = BALL.pollenDiameter / 2;
  const n = BALL.nectarDiameter / 2;
  const ground = -FIELD.tileThickness;
  const pollen = (id: string, position: Vec3): Part => ({
    id, position, color: COLOR.pollen, scoring: 'pollen', shape: { kind: 'ball', radius: p },
  });
  const traySpots: Vec2[] = [[73.6, 3.6], [73.6, 0], [73.6, -3.6], [76.75, 1.8], [76.75, -1.8]]; // Scaled from CAD
  return [
    {
      id: `garden-pollen-${a}`,
      name: `${title(a)} garden pollen`,
      // A line from the corner by the alliance area, touching the wall. M 10.3.1.
      parts: [0, 1, 2, 3].map((i) => pollen(`pollen-${i + 1}`, [
        s * (FIELD.insideHalf - p - i * 2 * p), s * (FIELD.insideHalf - p), p,
      ])),
    },
    {
      id: `preload-pollen-${a}`,
      name: `${title(a)} robots' starting pollen`,
      // Four per robot. They wait by the wall until there are robots to hold them. CAD, M figure 10-2.
      parts: Array.from({ length: 8 }, (_, i) => pollen(`pollen-${i + 1}`, [
        s * 73.05, -s * (26.41 + i * 2 * p), ground + p,
      ])),
    },
    {
      id: `tray-${a}`,
      name: `${title(a)} nectar tray`,
      parts: [
        rectangle('base', s * TRAY.xInner, s * TRAY.xOuter, -TRAY.halfWidth, TRAY.halfWidth, ground, ground + 0.5, COLOR.tray),
        rectangle('side-inner', s * TRAY.xInner, s * (TRAY.xInner + 0.15), -TRAY.halfWidth, TRAY.halfWidth, ground, TRAY.top, COLOR.tray),
        rectangle('side-outer', s * TRAY.xOuter, s * (TRAY.xOuter - 0.3), -TRAY.halfWidth, TRAY.halfWidth, ground, TRAY.top, COLOR.tray),
        rectangle('side-audience', s * TRAY.xInner, s * TRAY.xOuter, -TRAY.halfWidth, -TRAY.halfWidth + 0.3, ground, TRAY.top, COLOR.tray),
        rectangle('side-far', s * TRAY.xInner, s * TRAY.xOuter, TRAY.halfWidth, TRAY.halfWidth - 0.3, ground, TRAY.top, COLOR.tray),
        ...traySpots.map(([x, y], i): Part => ({
          id: `nectar-${i + 1}`, color: COLOR[a], scoring: `nectar-${a}`,
          shape: { kind: 'ball', radius: n }, position: [s * x, y, ground + 0.5 + n],
        })),
      ],
    },
  ];
}

// ------------------------------------------------------------------- landmarks

function landmarks(): Landmark[] {
  const list: Landmark[] = [{ name: 'Field center', element: 'floor', point: [0, 0, 0] }];
  const { outer, floor: z0 } = HIVE_LOCAL;
  for (const a of ALLIANCES) {
    const s = side(a);
    const lz = TAPE.loadingZone;
    const g = TAPE.garden;
    list.push(
      { name: `${title(a)} hive pivot`, element: `hive-${a}`, point: [0, 0, 0] },
      { name: `${title(a)} loading zone center`, element: `loading-zone-${a}`, point: [s * (lz.xInner + lz.xOuter) / 2, -s * (lz.yNear + lz.yFar) / 2, 0] },
      { name: `${title(a)} loading zone corner`, element: `loading-zone-${a}`, point: [s * lz.xInner, -s * lz.yNear, 0] },
      { name: `${title(a)} loading zone corner`, element: `loading-zone-${a}`, point: [s * lz.xInner, -s * lz.yFar, 0] },
      { name: `${title(a)} garden end`, element: `garden-${a}`, point: [s * g.alongInner, s * g.fieldSide, 0] },
    );
    for (const [end, label] of [['audience', 'audience'], ['scoring', 'far']] as const) {
      const y = end === 'scoring' ? outer : -outer;
      list.push(
        { name: `${title(a)} ${label} cell, opening center`, element: `hive-${a}`, point: [0, y, z0 + HIVE.openingHeight / 2] },
        { name: `${title(a)} ${label} cell, opening bottom`, element: `hive-${a}`, point: [0, y, z0] },
        { name: `${title(a)} ${label} cell, opening top`, element: `hive-${a}`, point: [0, y, z0 + HIVE.openingHeight] },
      );
    }
  }
  for (const { id, name } of FLOWERS) {
    list.push(
      { name: `${name}, top opening`, element: id, point: [0, 0, FLOWER.topHeight] },
      { name: `${name}, pickup opening`, element: id, point: [FLOWER.frontEdge, 0, 0] },
    );
  }
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      list.push({
        name: `${y < 0 ? 'Audience' : 'Far'} ${x < 0 ? 'left' : 'right'} corner`,
        element: 'floor', point: [x * FIELD.insideHalf, y * FIELD.insideHalf, 0],
      });
    }
  }
  return list;
}

// ---------------------------------------------------------------------- season

export const biobuzz: Season = {
  id: 'biobuzz',
  name: 'BIOBUZZ',
  years: '2026-2027',
  rulesVersion: 'Manual section 9 at Team Update 06, section 10 at Team Update 14',
  field: FIELD,
  robot: {
    startSize: ROBOT.startSize,
    startSizeRule: 'R102',
    limits: [
      { key: 'capacity', max: ROBOT.maxBallsHeld, warning: `Holding more than ${ROBOT.maxBallsHeld} balls is a foul (G407).` },
      { key: 'launchHeight', max: ROBOT.expandedSize[2], warning: `Launch height is over the ${ROBOT.expandedSize[2]} in height limit (R105).` },
      { key: 'placeHeight', max: ROBOT.expandedSize[2], warning: `Release height is over the ${ROBOT.expandedSize[2]} in height limit (R105).` },
      { key: 'placeHeight', min: FLOWER.topHeight, warning: `Release height is below the top of a flower (${FLOWER.topHeight} in), so nothing can go in.` },
    ],
    // Legal under G304: on its own side, touching the wall, clear of the flower and loading zone.
    exampleStart: {
      red: { x: -(FIELD.insideHalf - ROBOT.startSize[0] / 2), y: 0, headingDegrees: 0 },
      blue: { x: FIELD.insideHalf - ROBOT.startSize[0] / 2, y: 0, headingDegrees: 180 },
    },
    // Also legal under G304. Against the audience wall for red and the far wall for blue, clear of the garden and flower.
    partnerStart: {
      red: { x: -32, y: -(FIELD.insideHalf - ROBOT.startSize[1] / 2), headingDegrees: 90 },
      blue: { x: 32, y: FIELD.insideHalf - ROBOT.startSize[1] / 2, headingDegrees: 270 },
    },
  },
  elements: [
    venue(),
    floor(),
    perimeter(),
    ...ALLIANCES.flatMap(zones),
    frame(),
    ...ALLIANCES.map(hive),
    ...flowers(),
    ...ALLIANCES.flatMap(looseBalls),
  ],
  landmarks: landmarks(),
};
