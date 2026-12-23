import type { Match } from '../match/match';
import type { PracticeKind, Session } from '../practice/sessions';
import type { Tracker } from '../practice/tracker';
import { readFlower } from '../season';
import type { Alliance } from '../season/types';

/** What a session is worth writing down, from a match and the tracker that watched it. */
export function sessionOf(kind: PracticeKind, match: Match, tracker: Tracker, alliance: Alliance): Session {
  const record = match.result?.record ?? match.record();
  const score = match.result?.score ?? match.score();
  return {
    kind, at: Date.now(), points: score[alliance].total, // Balls are handed over in the accuracy drill, so there are no trips to time.
    cycles: kind === 'accuracy' ? [] : [...tracker.cycles], shots: tracker.judged, hits: tracker.hits,
    tips: record[alliance].tips, parked: record[alliance].parkedAtEnd > 0, flowers: record.flowers.filter((f) => readFlower(f).owner === alliance).length,
  };
}
