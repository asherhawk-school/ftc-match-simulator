import type { DriverInput } from '../drive/controls';
import type { Frame, Simulation } from '../drive/simulation';
import { PARKED, startMatch } from '../match/lineup';
import { MATCH_END, TELEOP_START, type Match } from '../match/match';
import { PersonDriver } from '../match/person';
import { advice, KINDS, type History, type PracticeKind } from '../practice/sessions';
import { judge, type StrategyResult } from '../practice/strategy';
import { Tracker } from '../practice/tracker';
import type { PlaceKind } from '../robot/mechanisms';
import { ComputerDriver, type Focus, type Skill } from '../season';
import type { Season } from '../season/types';
import { clockText } from '../ui/player';
import { PracticePanel } from '../ui/practicePanel';
import { startWork, type Work } from '../work/pool';
import { clockStatus } from './match';
import type { Mode, Status } from './mode';
import { sessionOf } from './session';

type Drill = Exclude<PracticeKind, 'match'>;
const COUNTDOWN = 3;
const RUNS = 12;
const PLANS: readonly Focus[] = ['tips', 'flowers', 'both'];

/** Short drills, how you are doing over time, and strategy tests. */
export class PracticeMode implements Mode {
  readonly live = true;
  readonly panel: HTMLElement;
  readonly view: PracticePanel;
  private run: { kind: Drill; match: Match; tracker: Tracker; person: PersonDriver; itself: boolean; from: number } | null = null;
  private last: { kind: Drill; itself: boolean } = { kind: 'cycles', itself: false };
  private countdown = 0;
  private seed = 1;
  private work: Work<StrategyResult> | null = null;

  constructor(private readonly sim: Simulation, private readonly season: Season, private readonly history: History, private readonly showRobots: (tags: readonly string[]) => void) {
    this.view = new PracticePanel({
      start: (kind, itself) => this.start(kind, itself),
      stop: () => this.finish(),
      again: () => this.start(this.last.kind, this.last.itself),
      clear: () => { this.history.clear(); this.view.showHistory(this.history.sessions); },
      compare: (left, opponents) => this.compare(left, opponents),
      stopComparing: () => this.stopComparing(),
    });
    this.panel = this.view.node;
  }

  enter(): void {
    this.toSetup();
  }
  leave(): void {
    this.run = null;
    this.stopComparing();
  }

  private toSetup(): void {
    this.run = null;
    this.sim.reset();
    this.showRobots([]);
    this.view.showHistory(this.history.sessions);
    this.view.show('setup');
  }

  private start(kind: Drill, itself: boolean): void {
    this.last = { kind, itself };
    this.stopComparing();
    this.seed = (this.seed * 7919 + Math.floor(performance.now())) % 1_000_000;
    const person = new PersonDriver(PARKED, itself ? new ComputerDriver('hard', this.seed) : null);
    person.fieldRelative = this.sim.fieldRelative;
    const { alliance } = this.sim;
    const from = kind === 'last60' ? MATCH_END - KINDS.last60.seconds : TELEOP_START;
    const match = startMatch(this.sim, this.season, { you: { alliance, station: 1, driver: person }, partner: 'none', opponents: 'none', seed: this.seed },
      { automaticNectar: [alliance], from, record: false });
    this.run = { kind, match, person, itself, from, tracker: new Tracker(this.sim, this.sim.you) };
    this.countdown = COUNTDOWN;
    this.showRobots([]);
    this.view.show('live');
    this.showCounts();
  }

  tick(seconds: number, inputs: readonly DriverInput[]): Frame {
    const { run, sim } = this;
    if (!run) return sim.frame;
    if (this.countdown > 0) {
      this.countdown -= Math.min(seconds, 0.1);
      return sim.frame;
    }
    run.person.input = inputs[0]!;
    sim.run(seconds, () => this.step());
    this.showCounts();
    return sim.frame;
  }

  /** One physics step of the drill. */
  step(): void {
    const { run } = this;
    if (!run) return;
    run.match.step();
    run.tracker.step(this.sim.stepSeconds);
    if (run.kind === 'accuracy' && !this.sim.you.held.length) this.refill();
    if (this.left <= 0 && (run.kind !== 'last60' || run.match.result)) this.finish();
  }

  /** Hands the robot pollen from the floor. */
  private refill(): void {
    const { sim: { you, game }, run } = this;
    const balls = game.loosePollen().slice(0, Math.min(4, you.values.capacity));
    if (!balls.length) return;
    you.mechanisms.load(balls);
    // Notice them now. The first one may be launched in the very next step.
    run?.tracker.step(0);
  }

  private get left(): number {
    const { run } = this;
    return run ? Math.max(0, KINDS[run.kind].seconds - (run.match.time - run.from)) : 0;
  }

  private showCounts(): void {
    const { run } = this;
    if (!run) return;
    const { tracker } = run;
    const trips = `${tracker.cycles.length} ${tracker.cycles.length === 1 ? 'trip' : 'trips'}`;
    this.view.setLive(run.kind, `${run.kind === 'accuracy' ? '' : `${trips}, `}${tracker.hits} of ${tracker.judged} shots in`);
  }

  private finish(): void {
    const { run } = this;
    if (!run) return;
    this.run = null;
    const session = sessionOf(run.kind, run.match, run.tracker, this.sim.alliance);
    const lines = advice(session, this.history.sessions, this.sim.you.values.capacity);
    // Stopping early or only watching would spoil the graphs.
    const early = run.match.time - run.from < KINDS[run.kind].seconds - 0.01;
    const note = run.itself ? 'This one is not in your progress graphs, because the robot drove itself.'
      : early ? 'This one is not in your progress graphs, because you stopped early.'
        : this.history.add(session) ? '' : 'Your browser blocks saving, so your progress will be lost when this page closes.';
    this.view.showHistory(this.history.sessions, run.kind);
    this.view.showResults(session, lines, note);
  }

  // ---- strategy

  private compare(left: number, opponents: Skill | 'none'): void {
    this.stopComparing();
    // Every plan plays the same matches, so a difference comes from the plan.
    const jobs = Array.from({ length: RUNS * PLANS.length }, (_, i) => ({ seed: Math.floor(i / PLANS.length) + 1, focus: PLANS[i % PLANS.length]!, left, opponents }));
    this.view.setComparing(0, jobs.length);
    this.work = startWork('strategy', jobs, this.sim.you.values, {
      progress: (done) => this.view.setComparing(done, jobs.length),
      finished: (results) => {
        this.stopComparing();
        this.view.showVerdict(judge(new Map(PLANS.map((focus, k) => [focus, results.filter((_, i) => i % PLANS.length === k)]))));
      },
      failed: (problem) => {
        this.stopComparing();
        this.view.say(`The comparison stopped: ${problem}`);
      },
    });
  }

  private stopComparing(): void {
    this.work?.cancel();
    this.work = null;
    this.view.setComparing(null, 0);
  }

  get status(): Status {
    const { run } = this;
    if (!run) return { score: this.sim.game.score(this.sim.onField), clock: null };
    if (this.countdown > 0) return { score: run.match.score(), clock: { time: String(Math.ceil(this.countdown)), phase: 'Get ready' } };
    const clock = run.kind === 'last60' ? clockStatus(run.match.clock) : { time: clockText(this.left), phase: KINDS[run.kind].name };
    return { score: run.match.result?.score ?? run.match.score(), clock };
  }

  setFieldRelative(on: boolean): void {
    if (this.run) this.run.person.fieldRelative = on;
  }
  reset(): void {
    if (this.run) this.start(this.run.kind, this.run.itself);
  }
  place(kind: PlaceKind): string | null {
    return this.run && this.countdown <= 0 ? this.sim.place(kind) : null;
  }
  enterNectar(): string | null {
    return this.run ? 'In drills, your drive team brings nectar in by itself.' : 'Start a drill first.';
  }
  robotChanged(): void {
    this.toSetup();
  }
}
