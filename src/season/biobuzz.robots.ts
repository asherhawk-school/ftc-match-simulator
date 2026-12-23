import type { RobotValues } from '../robot/profile';

/** Where a number came from, in a few words for the screen and a sentence for the hint. */
export interface Source {
  tag: 'Team data' | 'Published' | 'Estimate';
  from: string;
}

/** A robot someone can start from. Numbers it leaves out stay placeholders. */
export interface BaseRobot {
  id: string;
  name: string;
  about: string;
  numbers: Partial<Record<keyof RobotValues, Source & { value: number }>>;
}

/**
 * SOURCES, read on December 23, 2026:
 * - GB: goBILDA's mecanum StarterBot guide for this season (robot 3200-2627-0004) and its Strafer chassis page (3209-0001-0007).
 * - T38063: the public robot code of FTC Team 38063, who built this robot and tuned it on a real field.
 *   github.com/XrxcGH/FTC_2026_2027_Team38063 at commit 77b7bda: config/BioBuzzConstants.java and pedro/Constants.java.
 */
const team = (value: number, from: string) => ({ value, tag: 'Team data', from: `Team 38063: ${from}` } as const);
const published = (value: number, from: string) => ({ value, tag: 'Published', from: `goBILDA: ${from}` } as const);
const estimate = (value: number, from: string) => ({ value, tag: 'Estimate', from } as const);

/**
 * goBILDA's StarterBot launches out of its back. Here the launcher end counts as the
 * front, because the simulator launches forward, so its intake is on the back.
 */
export const STARTERBOT: BaseRobot = {
  id: 'starterbot',
  name: 'goBILDA StarterBot (mecanum)',
  about: 'A kit robot you can buy, with numbers Team 38063 measured on theirs. The launcher end counts as the front, so it picks up from the back.',
  numbers: {
    topSpeed: team(60.6, 'measured by their path tuner.'),
    strafeSpeed: team(50.6, 'measured by their path tuner.'),
    turnSpeed: estimate(230, 'Worked out from the top speed and the wheel spacing.'),
    timeToFull: estimate(0.5, 'Worked out from the motors (312 RPM, 24.3 kg-cm at a stall) and the weight.'),
    stopDistance: team(9.3, 'their braking measurements, worked out at top speed.'),
    weight: estimate(20, 'goBILDA lists the bare chassis at 9.4 lb. The rest is a guess.'),
    length: team(16.9, 'measured with a tape.'),
    width: team(18, 'from the robot drawing, 17.99 in.'),
    height: team(15.1, 'from CAD, with their camera on top.'),
    intakeSide: published(1, 'the intake is at the end away from the launcher.'),
    intakeWidth: team(10.4, 'from CAD, the gap between the two wedges that guide balls in.'),
    intakeReach: estimate(3, 'Their flower shovel reaches 3.8 in past the robot, and the ball sits a little inside that.'),
    intakeTime: estimate(1.2, 'Team 38063 needs about 5 seconds to take 4 pollen from a flower.'),
    capacity: published(4, 'carries up to four pollen.'),
    // One speed and angle that score from every distance in T38063's SHOT_TABLE (33 to 43 in, and 30 in once), in this
    // simulator with air drag. Their flywheel speed says the same: 1125 ticks/s at 28 a turn on a 96 mm wheel is 477 in/s,
    // and a ball rolled along a fixed hood leaves at a little under half of that.
    launchSpeed: estimate(215, 'Fits where Team 38063 scores from, 30 to 43 inches, and their flywheel speed.'),
    launchAngle: estimate(69, 'Fits where Team 38063 scores from, 30 to 43 inches.'),
    launchHeight: estimate(12.2, 'The top of the launcher ramp in goBILDA\'s CAD, as another team read it.'),
    launchForward: team(5.4, 'measured from the middle of the wheels to where the ball leaves.'),
    launchTime: team(0.7, 'timed at 0.69 s per pollen.'),
    turret: published(0, 'the launcher is fixed.'),
    placer: published(0, 'it launches pollen but has nothing that reaches the top of a flower.'),
  },
};

export const ROBOTS: readonly BaseRobot[] = [STARTERBOT];
