import type { AutoPlan } from '../auto/plan';
import type { Calibration } from '../drive/calibrate';
import type { RobotProfile } from '../robot/profile';
import { robotHardware } from './hardware';
import pathFollower from './java/PathFollower.java?raw';
import poseSource from './java/PoseSource.java?raw';
import { autoClassName, autoOpMode, driveOpMode, wheelCheck } from './opModes';
import type { ExportSettings } from './settings';

export interface JavaFile {
  name: string;
  text: string;
  about: string;
}

/** Every file for the TeamCode folder of FIRST's robot SDK, version 12.0. */
export function exportJava(plan: AutoPlan, profile: RobotProfile, calibration: Calibration, settings: ExportSettings): JavaFile[] {
  return [
    { name: `${autoClassName(plan)}.java`, about: 'This auto', text: autoOpMode(plan, profile, calibration, settings) },
    { name: 'RobotHardware.java', about: 'Motors, intake and launcher', text: robotHardware(profile, calibration, settings) },
    { name: 'PathFollower.java', about: 'Follows the path', text: pathFollower },
    { name: 'PoseSource.java', about: 'Knows where the robot is', text: poseSource },
    { name: 'BioBuzzDrive.java', about: 'Driving with a controller', text: driveOpMode(profile) },
    { name: 'WheelCheck.java', about: 'First test, on blocks', text: wheelCheck() },
  ];
}
