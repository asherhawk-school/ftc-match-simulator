/**
 * What a season file must provide.
 *
 * The renderer, camera and measuring tool only know the shapes in this file.
 * They know nothing about hives or flowers, so next year's game is a new
 * season file and not a rewrite.
 *
 * Units: inches and degrees.
 * Axes (seen from the audience): +x is right, toward the blue alliance.
 * +y is away from the audience. +z is up. The origin is the center of the
 * field, on top of the tiles. These match FIRST's official field CAD.
 */

import type { RobotKey } from '../robot/profile';

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];
export type Alliance = 'red' | 'blue';
export type BallKind = 'pollen' | 'nectar-red' | 'nectar-blue';

export type Shape =
  /** Box centered on the part position. */
  | { kind: 'box'; size: Vec3 }
  /** Square bar between two points. `up` picks which way `height` points. */
  | { kind: 'beam'; from: Vec3; to: Vec3; width: number; height: number; up?: Vec3 }
  /** Round bar between two points. */
  | { kind: 'tube'; from: Vec3; to: Vec3; radius: number }
  | { kind: 'ball'; radius: number }
  /** Flat outline in local x/y, pushed out along local +z. */
  | { kind: 'plate'; outline: readonly Vec2[]; holes?: readonly (readonly Vec2[])[]; thickness: number }
  /**
   * Thin flat panel through these corners, visible from both sides. `backing` makes it
   * solid for balls: how far it reaches behind the corners, and which way.
   */
  | { kind: 'sheet'; corners: readonly Vec3[]; backing?: Vec3 }
  /** AprilTag from the 36h11 family. Local +x is right, +y is up, +z faces the camera. */
  | { kind: 'tag'; tagId: number; size: number };

export interface Part {
  /** Unique within its element. */
  id: string;
  shape: Shape;
  color: string;
  /** 1 is solid. */
  opacity?: number;
  /** Position inside the element. */
  position?: Vec3;
  /** Local x and y directions inside the element. z follows from the two. */
  axes?: readonly [Vec3, Vec3];
  /** `drawn`: nothing bumps into it. `solid`: balls bump into it, but it is not drawn because it is not a real part. */
  only?: 'drawn' | 'solid';
  /** What this counts as when scoring elements are counted. */
  scoring?: BallKind;
}

export interface FieldElement {
  id: string;
  /** Shown to the user. */
  name: string;
  position?: Vec3;
  /** Turn about one field axis. Moving elements, like a hive, change `degrees`. */
  rotation?: { axis: 'x' | 'z'; degrees: number };
  /** What bumps into it: robots and balls, or only balls. Field walls come from `Season.field`. */
  solid?: true | 'balls';
  /** It turns during a match, so it needs its own moving body. */
  moves?: true;
  parts: readonly Part[];
}

/** A named point the measuring tool snaps to. It moves with its element. */
export interface Landmark {
  name: string;
  element: string;
  point: Vec3;
}

export interface RobotPose {
  x: number;
  y: number;
  headingDegrees: number;
}

export interface Season {
  id: string;
  name: string;
  years: string;
  /** Which version of the rules these numbers match. */
  rulesVersion: string;
  field: {
    /** Center to the inside face of the wall. */
    insideHalf: number;
    /** Center to the outside face of the wall. */
    outsideHalf: number;
    wallTop: number;
    tilePitch: number;
    tileThickness: number;
    /** Column letters from left to right, seen from the audience. */
    tileColumns: string;
  };
  robot: {
    startSize: Vec3;
    /** The rule that sets `startSize`. */
    startSizeRule: string;
    /** Settings that would break a rule or could not work on this field. */
    limits: readonly { key: RobotKey; min?: number; max?: number; warning: string }[];
    exampleStart: Record<Alliance, RobotPose>;
    /** Where the alliance's other robot starts. */
    partnerStart: Record<Alliance, RobotPose>;
  };
  elements: readonly FieldElement[];
  landmarks: readonly Landmark[];
}
