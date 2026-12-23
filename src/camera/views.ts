import type { Alliance, RobotPose, Season, Vec3 } from '../season/types';

export type ViewName = 'driver-red' | 'driver-blue' | 'top' | 'chase' | 'free';

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  /** Points up on the screen. */
  up: Vec3;
}

/** A standing driver's eyes, a step back from the wall. Not from the manual. */
const DRIVER = { eyeHeight: 62, stepBack: 40 };

export function driverView(season: Season, alliance: Alliance): CameraPose {
  const s = alliance === 'red' ? -1 : 1;
  return {
    position: [s * (season.field.outsideHalf + DRIVER.stepBack), 0, DRIVER.eyeHeight - season.field.tileThickness],
    target: [0, 0, 9],
    up: [0, 0, 1],
  };
}

/** Straight down with the audience at the bottom, like the drawings in the manual. */
export function topView(): CameraPose {
  return { position: [0, 0, 300], target: [0, 0, 0], up: [0, 1, 0] };
}

/** Behind and above the robot, looking where it is heading. */
export function chaseView(robot: RobotPose): CameraPose {
  const a = (robot.headingDegrees * Math.PI) / 180;
  const forward = [Math.cos(a), Math.sin(a)] as const;
  return {
    position: [robot.x - forward[0] * 46, robot.y - forward[1] * 46, 38],
    target: [robot.x + forward[0] * 26, robot.y + forward[1] * 26, 8],
    up: [0, 0, 1],
  };
}

export function freeViewStart(): CameraPose {
  return { position: [-84, -164, 108], target: [0, 0, 19], up: [0, 0, 1] };
}
