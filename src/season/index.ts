import { biobuzz } from './biobuzz';
import { biobuzzChecks } from './biobuzz.checks';
import type { FieldCheck } from '../field/check';
import type { Season } from './types';

/** The one line to change for a new season. */
export const currentSeason: { season: Season; checks: readonly FieldCheck[] } = {
  season: biobuzz,
  checks: biobuzzChecks,
};
