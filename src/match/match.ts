import { STEP } from '../drive/model';
import { STAND_STILL, type Orders, type SimRobot } from '../drive/robot';
import type { Simulation } from '../drive/simulation';
import {
  Fouls, isParked, MATCH, NOTHING, rankingPoints, scoreMatch, touchesWall,
  type AllianceRecord, type AllianceScore, type MatchRecord, type Penalty, type RankingPoints,
} from '../season';
import type { Alliance } from '../season/types';
import { Recording } from './replay';

export type Phase = 'auto' | 'transition' | 'teleop' | 'settling' | 'over';

export interface Clock {
  phase: Phase;
  /** Seconds since the match started. */
  time: number;
  /** Seconds left in this phase. */
  phaseLeft: number;
  /** Seconds left in the match, counting the transition. */
  left: number;
}

/** Decides what one robot does. Called once per physics step while robots may move. */
export interface Driver {
  orders(robot: SimRobot, match: Match): Orders;
}

/** What a computer driver looks at. A match is one, and so is driving alone. */
export interface Situation {
  readonly clock: Clock;
  readonly sim: Simulation;
  readonly drivers: readonly Driver[];
  readonly fouls: Pick<Fouls, 'pinning'>;
}

export interface MatchOptions {
  /** Drive teams that put their nectar on the field by themselves. */
  automaticNectar: readonly Alliance[];
  /** Seconds since the start of the match to begin at. */
  from?: number;
  /** Left out when nobody will watch it, which is faster. */
  record?: boolean;
}

export interface MatchEvent {
  at: number;
  alliance: Alliance;
  text: string;
}

export interface MatchResult {
  record: MatchRecord;
  score: Record<Alliance, AllianceScore>;
  ranking: Record<Alliance, RankingPoints>;
  penalties: readonly Penalty[];
  events: readonly MatchEvent[];
}

const AUTO_END = MATCH.autoSeconds;
export const TELEOP_START = AUTO_END + MATCH.transitionSeconds;
export const MATCH_END = TELEOP_START + MATCH.teleopSeconds;
/** GUESS. Seconds a drive team needs to put a nectar down after a tip, and between two of them. */
const NECTAR_DELAY = 2;
const NECTAR_PACE = 1.2;
/** M 10.5 waits until everything has come to rest. Balls that never quite stop end the wait here. */
const LONGEST_SETTLE = 12;
const SIDES: readonly Alliance[] = ['red', 'blue'];

/** Runs one match: the clock, who may move, nectar, fouls and the score. */
export class Match {
  readonly fouls: Fouls;
  readonly events: MatchEvent[] = [];
  readonly recording: Recording;
  result: MatchResult | null = null;
  time: number;
  private afterAuto: Record<Alliance, Pick<AllianceRecord, 'leftWall' | 'parkedAfterAuto'>> | null = null;
  private readonly tips = { red: 0, blue: 0 };
  private readonly nectarWait = { red: NECTAR_DELAY, blue: NECTAR_DELAY };
  private settling = 0;
  private scoreWait = 0;

  /** `drivers` are in the same order as the simulation's robots. */
  constructor(readonly sim: Simulation, readonly drivers: readonly Driver[], private readonly options: MatchOptions) {
    this.time = options.from ?? 0;
    this.fouls = new Fouls(sim.world.balls, sim.robots);
    this.recording = new Recording(sim.robots.length);
  }

  get clock(): Clock {
    const { time } = this;
    const phase: Phase = this.result ? 'over' : time < AUTO_END ? 'auto' : time < TELEOP_START ? 'transition' : time < MATCH_END ? 'teleop' : 'settling';
    const end = { auto: AUTO_END, transition: TELEOP_START, teleop: MATCH_END, settling: time, over: time }[phase];
    return { phase, time, phaseLeft: end - time, left: Math.max(0, MATCH_END - time) };
  }

  /** G403 and G404: robots may not power themselves between auto and driver control, or after the end. */
  get robotsMayMove(): boolean {
    const { phase } = this.clock;
    return phase === 'auto' || phase === 'teleop';
  }

  /** One physics step. */
  step(): void {
    if (this.result) return;
    const { phase, left } = this.clock;
    const moving = this.robotsMayMove;
    this.sim.step(this.sim.robots.map((robot, i) => (moving ? this.drivers[i]!.orders(robot, this) : STAND_STILL)));
    this.time += STEP;
    if (this.time >= AUTO_END) this.endAuto();
    this.noticeTips();
    if (phase !== 'settling') this.fouls.step(STEP, { time: this.time, auto: phase === 'auto', left });
    if (phase === 'teleop' || phase === 'auto') for (const a of this.options.automaticNectar) this.bringNectar(a, left);
    if (this.options.record !== false) {
      this.recording.step(STEP, this.time, this.sim);
      this.scoreWait -= STEP;
      if (this.scoreWait <= 0) {
        this.scoreWait = 0.25;
        const { red, blue } = this.score();
        this.recording.scores.push({ at: this.time, red: red.total, blue: blue.total });
      }
    }
    if (phase === 'settling') {
      this.settling += STEP;
      if ((this.sim.game.settled && this.settling > 0.5) || this.settling > LONGEST_SETTLE) this.finish();
    }
  }

  /** Runs the rest of the match without a screen. */
  playOut(): MatchResult {
    while (!this.result) this.step();
    return this.result;
  }

  /** The drive team puts a nectar down, even when that is a foul. Returns what to tell the driver, or null. */
  enterNectar(alliance: Alliance): string | null {
    const { left, time, phase } = this.clock;
    if (phase === 'settling' || phase === 'over') return 'The match is over.';
    const allowed = this.sim.game.allowedNectar(alliance, left) > 0;
    const problem = this.sim.enterNectar(alliance);
    if (problem || allowed) return problem;
    this.fouls.earlyNectar(alliance, { time, left, auto: phase === 'auto' });
    return 'Minor foul: that nectar was too early (G426).';
  }

  /** What would count if the match ended now. */
  record(): MatchRecord {
    const now = this.sim.game.record(this.sim.onField);
    const full = (a: Alliance): AllianceRecord => ({ ...NOTHING, ...now[a], ...this.afterAuto?.[a], ...this.fouls.points(a) });
    return { red: full('red'), blue: full('blue'), flowers: now.flowers };
  }

  score(): Record<Alliance, AllianceScore> {
    return scoreMatch(this.record());
  }

  private endAuto(): void {
    if (this.afterAuto) return;
    const began = this.options.from !== undefined && this.options.from > AUTO_END;
    const count = (a: Alliance) => (began ? { leftWall: 0, parkedAfterAuto: 0 } : this.endOfAuto(a));
    this.afterAuto = { red: count('red'), blue: count('blue') };
  }

  /** M 10.5 F: leaving and parking are assessed at the end of auto. This is what they would be right now. */
  private endOfAuto(a: Alliance): Pick<AllianceRecord, 'leftWall' | 'parkedAfterAuto'> {
    const mine = this.sim.onField.filter((r) => r.alliance === a);
    return {
      leftWall: mine.filter((r) => !touchesWall(r.pose, r.size)).length,
      parkedAfterAuto: mine.filter((r) => isParked(r.pose, r.size, a)).length,
    };
  }

  /** What an alliance's auto is worth, whether or not the 30 seconds are over. */
  autoScore(a: Alliance): { leave: boolean; parked: boolean; points: number } {
    const { leftWall, parkedAfterAuto } = this.afterAuto?.[a] ?? this.endOfAuto(a);
    const record: MatchRecord = { red: { ...NOTHING }, blue: { ...NOTHING }, flowers: [] };
    record[a] = { ...NOTHING, leftWall, parkedAfterAuto, tips: this.sim.game.hives[a].tips };
    return { leave: leftWall > 0, parked: parkedAfterAuto > 0, points: scoreMatch(record)[a].total };
  }

  private noticeTips(): void {
    for (const a of SIDES) {
      const { tips } = this.sim.game.hives[a];
      if (tips === this.tips[a]) continue;
      this.tips[a] = tips;
      this.events.push({ at: this.time, alliance: a, text: `Hive tip ${tips}` });
    }
  }

  private bringNectar(a: Alliance, left: number): void {
    if (!this.sim.game.allowedNectar(a, left)) {
      this.nectarWait[a] = NECTAR_DELAY;
      return;
    }
    this.nectarWait[a] -= STEP;
    if (this.nectarWait[a] > 0) return;
    this.nectarWait[a] = this.sim.enterNectar(a) ? 0.5 : NECTAR_PACE;
  }

  private finish(): void {
    const record = this.record();
    const score = scoreMatch(record);
    this.recording.scores.push({ at: this.time, red: score.red.total, blue: score.blue.total });
    this.result = { record, score, ranking: rankingPoints(record, score), penalties: this.fouls.all, events: this.events };
  }
}
