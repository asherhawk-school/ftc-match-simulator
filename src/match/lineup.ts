import { calibrate } from '../drive/calibrate';
import { STAND_STILL, type RobotSetup } from '../drive/robot';
import type { Simulation } from '../drive/simulation';
import { placeholderProfile, type RobotValues } from '../robot/profile';
import { startPose } from '../robot/start';
import { ComputerDriver, type Focus, type Skill } from '../season';
import type { Alliance, RobotPose, Season } from '../season/types';
import { Match, type Driver, type MatchOptions } from './match';

export interface Lineup {
  you: { alliance: Alliance; station: 1 | 2; driver: Driver; start?: RobotPose; charge?: number };
  /** Another person on this computer. They take the place of a computer robot. */
  second?: { with: 'partner' | 'opponent'; driver: Driver; values?: Readonly<RobotValues> };
  partner: Skill | 'none';
  opponents: Skill | 'none';
  seed: number;
  /** What computer robots on your side put first in the last minute. */
  focus?: Focus;
}

/** Stands where it started. */
export const PARKED: Driver = { orders: () => STAND_STILL };

const other = (a: Alliance): Alliance => (a === 'red' ? 'blue' : 'red');
let shared: { values: Readonly<RobotValues>; calibration: ReturnType<typeof calibrate> } | null = null;

/** Computer robots use the placeholder robot, so they do not change when you enter your own numbers. */
export function computerRobot() {
  return (shared ??= (({ values }) => ({ values, calibration: calibrate(values) }))(placeholderProfile()));
}

/** Puts everyone at their starting spots and returns the match, ready to run. */
export function startMatch(sim: Simulation, season: Season, lineup: Lineup, options: MatchOptions): Match {
  const { you, second, partner, opponents, seed, focus } = lineup;
  const seat = you.station === 1 ? 2 : 1;
  const drivers: Driver[] = [you.driver];
  const others: RobotSetup[] = [];
  const add = (alliance: Alliance, station: 1 | 2, driver: Driver, own?: Readonly<RobotValues>) => {
    const { values, calibration } = own ? { values: own, calibration: calibrate(own) } : computerRobot();
    others.push({ alliance, station, values, calibration, start: startPose(season, alliance, values.length, station === 2) });
    drivers.push(driver);
  };
  const computer = (skill: Skill, i: number, goal?: Focus) => new ComputerDriver(skill, seed * 97 + i, goal);
  if (second?.with === 'partner') add(you.alliance, seat, second.driver, second.values);
  else if (partner !== 'none') add(you.alliance, seat, computer(partner, 1, focus));
  for (const station of [1, 2] as const) {
    if (second?.with === 'opponent' && station === 1) add(other(you.alliance), 1, second.driver, second.values);
    else if (opponents !== 'none') add(other(you.alliance), station, computer(opponents, 1 + station));
  }
  const { length } = sim.you.values;
  sim.setUp([{
    alliance: you.alliance, station: you.station, seed, start: you.start ?? startPose(season, you.alliance, length, you.station === 2),
    ...(you.charge !== undefined && { charge: you.charge }),
  }, ...others]);
  return new Match(sim, drivers, options);
}

/** Two computer alliances, for testing and for watching. */
export function computerMatch(sim: Simulation, season: Season, skills: readonly [Skill, Skill], seed: number, options: Partial<MatchOptions> = {}): Match {
  return startMatch(sim, season, {
    you: { alliance: 'red', station: 1, driver: new ComputerDriver(skills[0], seed * 97) }, partner: skills[0], opponents: skills[1], seed,
  }, { automaticNectar: ['red', 'blue'], ...options });
}
