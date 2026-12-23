import type { Simulation } from '../drive/simulation';
import { startMatch } from '../match/lineup';
import { MATCH_END, type Driver } from '../match/match';
import { ComputerDriver, type Focus, type Skill } from '../season';
import type { Season } from '../season/types';

export interface StrategyJob {
  seed: number;
  focus: Focus;
  /** Seconds left when the robot starts to follow the strategy. */
  left: number;
  opponents: Skill | 'none';
}
export interface StrategyResult {
  yours: number;
  theirs: number;
  tips: number;
}
export const STRATEGIES: Record<Focus, string> = { tips: 'Keep tipping the hive', flowers: 'Fill flowers', both: 'Do whichever looks best' };

/** Seconds played before the strategy starts, so balls lie around like in a real match. */
const WARM_UP = 25;

/** Plays the end of a match with your robot driving itself, and counts what the last part was worth. */
export function tryStrategy(sim: Simulation, season: Season, { seed, focus, left, opponents }: StrategyJob): StrategyResult {
  const computer = new ComputerDriver('hard', seed * 53, 'tips');
  let before: { yours: number; theirs: number; tips: number } | null = null;
  const you: Driver = {
    orders: (robot, match) => {
      if (!before && match.clock.left <= left) {
        // Only what happens from here on counts. Balls in cells and flowers are only scored at the end.
        const { red, blue } = match.score();
        before = { yours: red.total, theirs: blue.total, tips: sim.game.hives.red.tips };
        computer.focus = focus;
      }
      return computer.orders(robot, match);
    },
  };
  const match = startMatch(sim, season, { you: { alliance: 'red', station: 1, driver: you }, partner: 'none', opponents, seed },
    { automaticNectar: ['red', 'blue'], from: MATCH_END - Math.min(120, left + WARM_UP), record: false });
  const { score } = match.playOut();
  const start = before as { yours: number; theirs: number; tips: number } | null;
  return { yours: score.red.total - (start?.yours ?? 0), theirs: score.blue.total - (start?.theirs ?? 0), tips: sim.game.hives.red.tips - (start?.tips ?? 0) };
}

const points = (v: number) => `${v.toFixed(0)} ${v.toFixed(0) === '1' ? 'point' : 'points'}`;

export interface Verdict {
  averages: { focus: Focus; points: number; tips: number }[];
  text: string;
}

/** Compares strategies on points won by, run by run. Each run starts the same for every strategy. */
export function judge(results: ReadonlyMap<Focus, readonly StrategyResult[]>): Verdict {
  const gain = (r: StrategyResult) => r.yours - r.theirs;
  const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
  const averages = [...results].map(([focus, list]) => ({ focus, points: mean(list.map(gain)), tips: mean(list.map((r) => r.tips)) })).sort((a, b) => b.points - a.points);
  const [first, second] = averages;
  if (!first || !second) return { averages, text: '' };
  const a = results.get(first.focus)!;
  const b = results.get(second.focus)!;
  const pairs = a.slice(0, b.length).map((r, i) => gain(r) - gain(b[i]!));
  const lead = mean(pairs);
  const spread = Math.sqrt(mean(pairs.map((p) => (p - lead) ** 2)) / Math.max(1, pairs.length - 1));
  const sure = lead > 2 * spread && lead > 0.5;
  return {
    averages,
    text: sure
      ? `"${STRATEGIES[first.focus]}" is better, by about ${points(lead)} over "${STRATEGIES[second.focus].toLowerCase()}" (give or take ${(2 * spread).toFixed(0)}).`
      : `Too close to call. "${STRATEGIES[first.focus]}" came out ${points(lead)} ahead, but luck alone could make a difference of ${points(2 * spread)}.`,
  };
}
