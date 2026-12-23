import { Simulation } from '../../src/drive/simulation';
import { STAND_STILL, type Orders, type SimRobot } from '../../src/drive/robot';
import { buildField } from '../../src/field/buildField';
import type { Driver, Match } from '../../src/match/match';
import { placeholderProfile } from '../../src/robot/profile';
import { biobuzz } from '../../src/season/biobuzz';

export function newSimulation(): Simulation {
  return new Simulation(biobuzz, buildField(biobuzz), placeholderProfile());
}

/** Does what the test says. */
export class Script implements Driver {
  constructor(private readonly what: (time: number, robot: SimRobot, match: Match) => Partial<Orders> = () => ({})) {}
  orders(robot: SimRobot, match: Match): Orders {
    return { ...STAND_STILL, ...this.what(match.time, robot, match) };
  }
}

/** Runs a match until a time. */
export function runUntil(match: Match, time: number): void {
  while (match.time < time && !match.result) match.step();
}
