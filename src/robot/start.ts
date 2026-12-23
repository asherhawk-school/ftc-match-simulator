import type { Alliance, RobotPose, Season } from '../season/types';

/** The season's example start, moved so a robot of this length still touches the wall with its back. */
export function startPose(season: Season, alliance: Alliance, length: number, partner = false): RobotPose {
  const pose = season.robot[partner ? 'partnerStart' : 'exampleStart'][alliance];
  const wall = season.field.insideHalf - length / 2;
  return partner ? { ...pose, y: Math.sign(pose.y) * wall } : { ...pose, x: Math.sign(pose.x) * wall };
}
