import type { FieldCheck } from '../field/check';
import { biobuzz } from './biobuzz';
import { biobuzzChecks } from './biobuzz.checks';
import type { Season } from './types';

/** The lines to change for a new season. */
export const currentSeason: { season: Season; checks: readonly FieldCheck[] } = {
  season: biobuzz,
  checks: biobuzzChecks,
};
export { GUESSES } from './biobuzz';
export { BiobuzzGame as Game } from './biobuzz.game';
