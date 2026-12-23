import type { FieldCheck } from '../field/check';
import { biobuzz } from './biobuzz';
import { biobuzzChecks } from './biobuzz.checks';
import type { Season } from './types';

/** The lines to change for a new season. */
export const currentSeason: { season: Season; checks: readonly FieldCheck[] } = {
  season: biobuzz,
  checks: biobuzzChecks,
};
export { BALL_WEIGHT, GUESSES } from './biobuzz';
export { ROBOTS, STARTERBOT, type BaseRobot, type Source } from './biobuzz.robots';
export { BiobuzzGame as Game } from './biobuzz.game';
export { MATCH } from './biobuzz';
export { ComputerDriver, parkingSpot, type Focus, type Skill } from './biobuzz.computer';
export { emptyAuto, EXAMPLE_AUTOS, exampleAuto, intakeAndShootAuto, planWarnings } from './biobuzz.autos';
export { fieldMap } from './biobuzz.map';
export { Fouls, type Penalty } from './biobuzz.fouls';
export { LINES, NOTHING, rankingPoints, readFlower, scoreMatch, type AllianceRecord, type AllianceScore, type LineId, type MatchRecord, type RankingPoints } from './biobuzz.scoring';
export { isParked, touchesWall } from './biobuzz.referee';
