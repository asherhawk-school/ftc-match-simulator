import type { DriverInput } from '../drive/controls';
import type { Frame, Simulation } from '../drive/simulation';
import { PARKED, startMatch } from '../match/lineup';
import { TELEOP_START, type Clock, type Driver, type Match } from '../match/match';
import { PersonDriver } from '../match/person';
import type { Session } from '../practice/sessions';
import { Tracker } from '../practice/tracker';
import type { PlaceKind } from '../robot/mechanisms';
import type { RobotValues } from '../robot/profile';
import { ComputerDriver, MATCH } from '../season';
import type { Alliance, RobotPose, Season } from '../season/types';
import { foulEntry, MatchPanel, type AutoChoice, type LogEntry } from '../ui/matchPanel';
import { clockText, Player } from '../ui/player';
import type { Mode, Status } from './mode';
import { sessionOf } from './session';

export interface MatchModeEvents {
  /** The robots on the field changed. */
  showRobots(tags: readonly string[]): void;
  /** A different alliance was chosen in the setup form. */
  allianceChosen(alliance: Alliance): void;
  twoPeople(on: boolean): void;
  controllers(): number;
  values(): Readonly<RobotValues>;
  /** A saved auto as something that can drive, with where it starts. */
  auto(choice: AutoChoice): { driver: Driver; start?: RobotPose } | null;
  /** You drove a whole match, so it counts as practice. */
  finished(session: Session): void;
}

const COUNTDOWN = 3;
const PHASES: Record<Clock['phase'], string> = { auto: 'Autonomous', transition: 'Pick up controllers', teleop: 'Driver control', settling: 'Waiting for balls to stop', over: 'Final' };

/** The clock as shown at a field: it counts down through each part of the match. */
export function clockStatus({ phase, phaseLeft }: Clock): { time: string; phase: string } {
  const last = phase === 'teleop' && phaseLeft <= MATCH.finalSeconds;
  return { time: phase === 'settling' || phase === 'over' ? '0:00' : clockText(phaseLeft), phase: last ? 'Flowers are open' : PHASES[phase] };
}

export class MatchMode implements Mode {
  readonly panel: HTMLElement;
  readonly view: MatchPanel;
  private match: Match | null = null;
  private people: PersonDriver[] = [];
  private countdown = 0;
  private paused = false;
  private replaying = false;
  private seed = 1;
  private tracker: Tracker | null = null;
  private readonly player = new Player((t) => {
    const from = this.match?.recording.times[0] ?? 0;
    return clockText(Math.max(0, this.clockAt(from + t).phaseLeft));
  });

  constructor(private readonly sim: Simulation, private readonly season: Season, private readonly events: MatchModeEvents) {
    this.view = new MatchPanel({
      start: () => this.start(),
      pause: () => { this.paused = !this.paused; this.view.setPaused(this.paused); },
      end: () => this.toSetup(),
      watch: () => { this.replaying = true; this.player.load(this.recordedLength, true); },
      again: () => this.toSetup(),
    }, this.player.node);
    this.panel = this.view.node;
  }

  get live(): boolean {
    return !this.replaying;
  }

  enter(): void {
    this.view.setAlliance(this.sim.alliance);
    this.toSetup();
  }

  leave(): void {
    this.match = null;
    this.replaying = false;
    this.events.twoPeople(false);
  }

  private toSetup(): void {
    this.match = null;
    this.replaying = false;
    this.countdown = 0;
    this.events.twoPeople(false);
    this.sim.reset();
    this.events.showRobots([]);
    this.view.show('setup');
  }

  private start(): void {
    const { alliance, station, auto, teleop, partner, opponents, second, nectar } = this.view.setup;
    if (alliance !== this.sim.alliance) this.events.allianceChosen(alliance);
    this.seed = (this.seed * 7919 + Math.floor(performance.now())) % 1_000_000;
    const program = this.events.auto(auto);
    const itself = new ComputerDriver(teleop === 'itself' ? 'hard' : 'medium', this.seed);
    const you = new PersonDriver(auto === 'still' ? PARKED : program?.driver ?? itself, teleop === 'itself' ? itself : null);
    you.fieldRelative = this.sim.fieldRelative;
    this.people = [you];
    if (second !== 'nobody') this.people.push(new PersonDriver(new ComputerDriver('medium', this.seed + 5)));
    const number = Number(station) as 1 | 2;
    this.match = startMatch(this.sim, this.season, {
      you: { alliance, station: number, driver: you, ...(program?.start && { start: program.start }) },
      ...(second !== 'nobody' && { second: { with: second, driver: this.people[1]!, values: this.events.values() } }),
      partner, opponents, seed: this.seed,
    }, { automaticNectar: nectar === 'automatic' || teleop === 'itself' ? ['red', 'blue'] : [alliance === 'red' ? 'blue' : 'red'] });
    this.events.twoPeople(second !== 'nobody');
    const drivers = this.match.drivers;
    this.events.showRobots(this.sim.robots.map((r, i) => (i === 0 ? (teleop === 'itself' ? 'Your robot' : 'You') : drivers[i] === this.people[1] ? 'Driver 2' : r.alliance === alliance ? 'Partner' : '')));
    this.tracker = null;
    this.paused = false;
    this.replaying = false;
    this.countdown = COUNTDOWN;
    this.view.show('live');
  }

  tick(seconds: number, inputs: readonly DriverInput[]): Frame {
    const { match } = this;
    this.view.setControllers(this.events.controllers());
    if (!match) return this.sim.frame;
    if (this.replaying) {
      this.player.tick(seconds);
      return match.recording.at(this.recordedStart + this.player.time);
    }
    if (this.paused || match.result) return this.sim.frame;
    if (this.countdown > 0) {
      this.countdown -= Math.min(seconds, 0.1);
      return this.sim.frame;
    }
    this.people.forEach((p, i) => { p.input = inputs[i] ?? p.input; });
    this.sim.run(seconds, () => this.step(match));
    this.view.follow(this.log(match));
    if (match.result) this.finish(match);
    return this.sim.frame;
  }

  private finish(match: Match): void {
    this.view.showResults(match.result!, this.sim.alliance, this.player.node);
    this.player.load(this.recordedLength, false);
    this.events.twoPeople(false);
    if (this.tracker && this.view.setup.teleop === 'me') this.events.finished(sessionOf('match', match, this.tracker, this.sim.alliance));
  }

  /** One physics step. Your trips and shots only count in driver control. */
  private step(match: Match): void {
    match.step();
    if (match.time < TELEOP_START) return;
    this.tracker ??= new Tracker(this.sim, this.sim.you);
    this.tracker.step(this.sim.stepSeconds);
  }

  private log(match: Match): LogEntry[] {
    const entries: LogEntry[] = [
      ...match.events.map((e) => ({ at: e.at, alliance: e.alliance, who: e.alliance === 'red' ? 'Red' : 'Blue', text: e.text })),
      ...match.fouls.all.map(foulEntry),
    ];
    return entries.sort((a, b) => a.at - b.at);
  }

  get status(): Status {
    const { match } = this;
    if (!match) return { score: this.sim.game.score(this.sim.onField), clock: null };
    if (this.replaying) {
      const at = this.recordedStart + this.player.time;
      return { score: match.recording.scoreAt(at), clock: { ...clockStatus(this.clockAt(at)), phase: 'Replay' } };
    }
    if (this.countdown > 0) return { score: match.score(), clock: { time: String(Math.ceil(this.countdown)), phase: 'Get ready' } };
    return { score: match.result?.score ?? match.score(), clock: clockStatus(match.clock) };
  }

  private get recordedStart(): number {
    return this.match?.recording.times[0] ?? 0;
  }
  private get recordedLength(): number {
    return (this.match?.recording.length ?? 0) - this.recordedStart;
  }

  /** The match clock at a moment of the recording. */
  private clockAt(time: number): Clock {
    const auto = MATCH.autoSeconds;
    const teleop = auto + MATCH.transitionSeconds;
    const end = teleop + MATCH.teleopSeconds;
    const [phase, until]: [Clock['phase'], number] = time < auto ? ['auto', auto] : time < teleop ? ['transition', teleop] : time < end ? ['teleop', end] : ['settling', time];
    return { phase, time, phaseLeft: until - time, left: Math.max(0, end - time) };
  }

  reset(): void {
    if (!this.match) this.sim.reset();
  }

  place(kind: PlaceKind, person: number): string | null {
    const robot = this.robotOf(person);
    if (!robot) return null;
    return this.sim.place(kind, robot);
  }

  enterNectar(person: number): string | null {
    const robot = this.robotOf(person, false);
    return robot && this.match ? this.match.enterNectar(robot.alliance) : null;
  }

  setFieldRelative(on: boolean): void {
    if (this.people[0]) this.people[0].fieldRelative = on;
  }

  /** Only for the second person. The first one's choice is shared with driving alone. */
  switchMode(person: number): void {
    const p = this.people[person];
    if (p) p.fieldRelative = !p.fieldRelative;
  }

  /** The robot a person may control right now. */
  private robotOf(person: number, driving = true) {
    const { match } = this;
    if (!match || match.result || this.paused || this.countdown > 0 || (driving && match.clock.phase !== 'teleop')) return null;
    const i = match.drivers.indexOf(this.people[person]!);
    return i < 0 ? null : this.sim.robots[i]!;
  }

  robotChanged(): void {
    // New numbers would change a match halfway through, so it starts over.
    this.toSetup();
  }
}
