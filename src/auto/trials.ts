import type { Simulation } from '../drive/simulation';
import { startMatch } from '../match/lineup';
import type { Match } from '../match/match';
import { bell, seededRandom } from '../robot/mechanisms';
import { MATCH } from '../season';
import type { RobotPose, Season } from '../season/types';
import { AutoDriver, NO_ERRORS, startOf, type Errors } from './driver';
import type { AutoPlan } from './plan';

/** How big the random errors are. About two thirds of runs are within these. GUESSES until measured. */
export interface ErrorSizes {
  /** Inches the robot is set down wrong by. */
  start: number;
  /** Degrees. */
  startHeading: number;
  /** The emptiest battery a run may start with, in percent. */
  lowestBattery: number;
  /** Percent of the distance driven. */
  slip: number;
  /** Degrees over the whole 30 seconds. */
  headingDrift: number;
}
export const USUAL_ERRORS: ErrorSizes = { start: 0.5, startHeading: 1, lowestBattery: 40, slip: 2, headingDrift: 2 };

export interface Goals {
  leave: boolean;
  tips: number;
  park: boolean;
}

export interface Outcome {
  leave: boolean;
  tips: number;
  parked: boolean;
  fouls: number;
  points: number;
  /** Where the robot was when auto ended. */
  end: RobotPose;
  /** Whether it got through the whole plan in time. */
  finished: boolean;
}

export function randomErrors(seed: number, sizes: ErrorSizes): Errors {
  const random = seededRandom(seed * 7717 + 13);
  const b = () => bell(random);
  return {
    startX: sizes.start * b(), startY: sizes.start * b(), startHeading: sizes.startHeading * b(),
    charge: (sizes.lowestBattery + (100 - sizes.lowestBattery) * random()) / 100,
    slipForward: (sizes.slip / 100) * b(), slipStrafe: (sizes.slip / 100) * b(),
    headingDrift: (sizes.headingDrift / MATCH.autoSeconds) * b(),
  };
}

/** Sets up one run of a plan, with no other robots. */
export function startAuto(sim: Simulation, season: Season, plan: AutoPlan, errors: Errors, seed: number, record: boolean): { match: Match; driver: AutoDriver } {
  const start = startOf(plan);
  // The wall keeps the robot from being set down outside the field.
  const { length, width } = sim.you.values;
  const h = ((start.headingDegrees + errors.startHeading) * Math.PI) / 180;
  const limit = (a: number, b: number) => season.field.insideHalf - (Math.abs(Math.cos(h)) * a + Math.abs(Math.sin(h)) * b) / 2;
  const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));
  let driver: AutoDriver | null = null;
  const match = startMatch(sim, season, {
    you: {
      alliance: plan.alliance, station: 1, charge: errors.charge,
      driver: { orders: (robot, m) => (driver ??= new AutoDriver(plan, robot, errors)).orders(robot, m) },
      start: { x: clamp(start.x + errors.startX, limit(length, width)), y: clamp(start.y + errors.startY, limit(width, length)), headingDegrees: start.headingDegrees + errors.startHeading },
    },
    partner: 'none', opponents: 'none', seed,
  }, { automaticNectar: [], record });
  driver = new AutoDriver(plan, sim.you, errors);
  return { match, driver };
}

/** Whether nothing can change anymore, so the rest of auto does not have to be played. */
export const isSettled = (match: Match, driver: AutoDriver, sim: Simulation): boolean =>
  match.time > MATCH.autoSeconds ? sim.game.settled : driver.finished && sim.game.settled && Math.hypot(...sim.you.chassis.velocity) < 0.5;

export function outcomeOf(match: Match, driver: AutoDriver, sim: Simulation): Outcome {
  const score = match.autoScore(sim.alliance);
  return {
    leave: score.leave, tips: sim.game.hives[sim.alliance].tips, parked: score.parked,
    fouls: match.fouls.all.filter((p) => p.alliance === sim.alliance && (p.size === 'minor' || p.size === 'major')).length,
    points: score.points, end: sim.you.pose, finished: driver.finished,
  };
}

/** Plays one run without a screen. */
export function runTrial(sim: Simulation, season: Season, plan: AutoPlan, seed: number, sizes: ErrorSizes | null): Outcome {
  const { match, driver } = startAuto(sim, season, plan, sizes ? randomErrors(seed, sizes) : NO_ERRORS, seed, false);
  const latest = MATCH.autoSeconds + MATCH.transitionSeconds - 0.5; // Tips that finish before driver control still count for auto.
  while (match.time < latest && !isSettled(match, driver, sim)) match.step();
  return outcomeOf(match, driver, sim);
}

export const goalsFrom = ({ leave, tips, parked }: Outcome): Goals => ({ leave, tips, park: parked });

/** What went wrong, or an empty list when every goal was reached. */
export function misses(outcome: Outcome, goals: Goals): string[] {
  const list: string[] = [];
  if (goals.leave && !outcome.leave) list.push('Did not leave the wall');
  if (outcome.tips < goals.tips) list.push(outcome.tips ? `Tipped the hive ${outcome.tips} of ${goals.tips} times` : 'Did not tip the hive');
  if (goals.park && !outcome.parked) list.push('Did not park');
  if (outcome.fouls) list.push('Got a foul');
  if (!outcome.finished) list.push('Ran out of time');
  return list;
}

export interface Summary {
  runs: number;
  worked: number;
  averagePoints: number;
  /** Most common first. A run can miss more than one goal. */
  reasons: { reason: string; count: number }[];
}

export function summarize(outcomes: readonly Outcome[], goals: Goals): Summary {
  const reasons = new Map<string, number>();
  let worked = 0;
  for (const outcome of outcomes) {
    const missed = misses(outcome, goals);
    if (!missed.length) worked += 1;
    for (const reason of missed) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  return {
    runs: outcomes.length, worked,
    averagePoints: outcomes.reduce((sum, o) => sum + o.points, 0) / Math.max(1, outcomes.length),
    reasons: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
}

