// Rapier works in meters and kilograms. Everything outside src/physics is in inches, pounds and ounces.
export const METERS = 0.0254;
export const KILOGRAMS = 0.45359237;
export const KILOGRAMS_PER_OUNCE = KILOGRAMS / 16;

/**
 * Who bumps into whom. Rapier wants "what I am" in the high 16 bits and "what I hit"
 * in the low ones, and both sides have to agree.
 */
const ROBOT = 1;
const BALL = 2;
const FOR_ROBOTS = 4;
const FOR_BALLS = 8;
const group = (is: number, hits: number) => (is << 16) | hits;
export const GROUPS = {
  robot: group(ROBOT, ROBOT | BALL | FOR_ROBOTS),
  ball: group(BALL, BALL | ROBOT | FOR_BALLS),
  /** A ball that just left a robot, until it is clear of it. */
  leavingBall: group(BALL, BALL | FOR_BALLS),
  forRobots: group(FOR_ROBOTS, ROBOT),
  forBalls: group(FOR_BALLS, BALL),
} as const;
