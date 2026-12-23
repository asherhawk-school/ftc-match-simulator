import type { Alliance, RobotPose, Season } from '../season/types';

/** The season's example start, moved so a robot of this length still touches the wall. */
export function startPose(season: Season, alliance: Alliance, length: number): RobotPose {
  const pose = season.robot.exampleStart[alliance];
  return { ...pose, x: Math.sign(pose.x) * (season.field.insideHalf - length / 2) };
}
