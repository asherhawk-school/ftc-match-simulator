import { NO_ERRORS, startOf, type AutoDriver } from '../auto/driver';
import { mirrored, PlanEditor } from '../auto/editor';
import { movedFrom, TEST_PATHS } from '../auto/realTest';
import { fromFile, Library, newId, plainName, toFile } from '../auto/library';
import { limitsOf, Timeline, toSteps, type AutoPlan } from '../auto/plan';
import { goalsFrom, isSettled, misses, outcomeOf, startAuto, summarize, USUAL_ERRORS, type ErrorSizes, type Goals, type Outcome } from '../auto/trials';
import type { Frame, Simulation } from '../drive/simulation';
import type { Match } from '../match/match';
import { exportJava } from '../export';
import { readSettings, withSetting, type ExportSettings } from '../export/settings';
import { zip } from '../export/zip';
import type { RobotProfile } from '../robot/profile';
import { emptyAuto, EXAMPLE_AUTOS, fieldMap, MATCH, planWarnings } from '../season';
import type { Alliance, RobotPose, Season, Vec2 } from '../season/types';
import { AutoPanel } from '../ui/autoPanel';
import { ComparePanel } from '../ui/comparePanel';
import { ExportPanel } from '../ui/exportPanel';
import { saveFile } from '../ui/files';
import { PathCanvas } from '../ui/pathCanvas';
import { Player } from '../ui/player';
import { TimelineBar } from '../ui/timelineBar';
import { startWork, type Work } from '../work/pool';
import type { Mode, Status } from './mode';

export interface AutoModeEvents {
  showRobots(tags: readonly string[]): void;
  allianceChosen(alliance: Alliance): void;
  /** The plan as it is drawn on the 3D field, or null to clear it. */
  showPlan(timeline: Timeline | null): void;
  ghost(pose: RobotPose | null): void;
  profile(): RobotProfile;
  savedSettings: string | null;
  saveSettings(text: string): void;
}

const RUNS = 100;
/** Physics steps per screen frame, so a slow computer falls behind instead of freezing. */
const MOST_STEPS = 60;

/** Designing an autonomous, watching it, and finding out how often it works. */
export class AutoMode implements Mode {
  readonly panel: HTMLElement;
  readonly view: AutoPanel;
  readonly editor: PlanEditor;
  timeline!: Timeline;
  private readonly canvas: PathCanvas;
  private readonly bar: TimelineBar;
  private readonly player = new Player((t) => `${t.toFixed(1)} s`, 'Time in auto');
  private run: { match: Match; driver: AutoDriver; outcome: Outcome | null } | null = null;
  private stale = true;
  private on = false;
  private goals: Goals | null = null;
  private goalsAreYours = false;
  private errors: ErrorSizes = USUAL_ERRORS;
  private work: Work<Outcome> | null = null;
  private outcomes: Outcome[] = [];
  private trail: Vec2[] = [];
  private settings: ExportSettings;
  private readonly exporting: ExportPanel;
  private readonly compare: ComparePanel;

  constructor(private readonly sim: Simulation, private readonly season: Season, readonly library: Library, private readonly events: AutoModeEvents) {
    // The first one in the list is what opens, so save the bigger example last.
    if (!library.plans.length) for (const make of EXAMPLE_AUTOS) library.save(this.example(make(sim.alliance, sim.you.values.length), sim.alliance));
    this.editor = new PlanEditor(library.plans[0]!, () => this.planChanged(), season.field.insideHalf);
    this.timeline = this.planned();
    this.canvas = new PathCanvas(this.editor, fieldMap(), season.field.insideHalf, () => sim.you.values, () => this.timeline);
    this.bar = new TimelineBar(MATCH.autoSeconds, (point) => this.editor.select(point));
    this.view = new AutoPanel(this.editor, {
      open: (id) => this.open(library.plans.find((p) => p.id === id)!),
      create: () => this.add({ id: newId(), name: 'New auto', alliance: this.plan.alliance, points: emptyAuto(this.plan.alliance, sim.you.values.length) }),
      example: (name) => this.addExample(name),
      duplicate: () => this.add({ ...structuredClone(this.plan), id: newId() }),
      mirror: () => this.add({ ...mirrored(this.plan), id: newId() }),
      remove: () => this.remove(),
      rename: (name) => { this.editor.change((p) => { p.name = library.freeName(name.trim() || 'Auto', p.id); }); },
      download: () => saveFile(`${plainName(this.plan.name)}.auto.json`, toFile(this.plan, season.name)),
      read: (file) => void this.read(file),
      runMany: () => this.runMany(),
      stopMany: () => this.stopMany(),
      goals: (goals) => { this.goals = goals; this.goalsAreYours = true; this.showOutcomes(); },
      errors: (sizes) => { this.errors = sizes; this.stopMany(); this.clearOutcomes(); },
    }, this.canvas.node, this.player.node, this.bar.node, this.errors, [...EXAMPLE_AUTOS.map((make) => make('red').name), ...TEST_PATHS.map((t) => t.name)]);
    this.settings = readSettings(events.savedSettings);
    this.exporting = new ExportPanel(this.settings, {
      changed: (settings) => this.setSettings(settings),
      files: () => exportJava(this.plan, events.profile(), this.sim.calibration, this.settings),
      save: (files) => (files.length === 1 ? saveFile(files[0]!.name, files[0]!.text) : saveFile(`${plainName(this.plan.name)}-java.zip`, zip(files), 'application/zip')),
    });
    this.compare = new ComparePanel({
      settings: () => this.settings,
      correct: (key, value) => {
        this.setSettings(withSetting(this.settings, key, value));
        this.exporting.setSettings(this.settings);
      },
    });
    this.view.extra.append(this.exporting.node, this.compare.node);
    this.panel = this.view.node;
    this.player.load(MATCH.autoSeconds, false);
    this.view.setRunning(null, RUNS);
  }

  readonly live = true;

  get plan(): AutoPlan {
    return this.editor.plan;
  }

  private example({ name, points }: Pick<AutoPlan, 'name' | 'points'>, alliance: Alliance): AutoPlan {
    return { id: newId(), name: this.library.freeName(name), alliance, points };
  }

  private addExample(name: string): void {
    const test = TEST_PATHS.find((t) => t.name === name);
    if (test) this.add({ ...structuredClone(test), id: newId() });
    const { alliance } = this.plan;
    const made = EXAMPLE_AUTOS.map((make) => make(alliance, this.sim.you.values.length)).find((e) => e.name === name);
    if (made) this.add(this.example(made, alliance));
  }

  private setSettings(settings: ExportSettings): void {
    this.settings = settings;
    this.events.saveSettings(JSON.stringify(settings));
  }

  private planned(): Timeline {
    const { values, calibration } = this.sim.you;
    return new Timeline(this.plan, toSteps(this.plan, limitsOf(values, calibration)), values);
  }

  enter(): void {
    this.on = true;
    this.goalsAreYours = false;
    this.open(this.plan);
  }

  leave(): void {
    this.on = false;
    this.stopMany();
    this.player.playing = false;
    this.events.showPlan(null);
    this.events.ghost(null);
  }

  /** The plan, the robot or the selection changed. */
  private planChanged(): void {
    const before = JSON.stringify([this.timeline.plan, this.sim.you.values]);
    if (JSON.stringify([this.plan, this.sim.you.values]) !== before || this.stale) {
      this.stale = true;
      this.timeline = this.planned();
      if (!this.library.save(this.plan)) this.view.say('This browser does not save autos, so save this one as a file.');
      else this.view.say('');
      this.stopMany();
      this.clearOutcomes();
      this.player.load(MATCH.autoSeconds, false);
    }
    this.show();
  }

  private show(): void {
    if (!this.on) return;
    this.view.showLibrary(this.library.plans, this.plan);
    this.view.show(this.timeline, planWarnings(this.plan, this.timeline, this.sim.you.values));
    this.bar.show(this.timeline);
    this.events.showPlan(this.timeline);
    this.exporting.refresh();
    this.canvas.draw();
  }

  private open(plan: AutoPlan): void {
    this.stale = true;
    this.goalsAreYours = false;
    this.editor.open(plan);
    if (plan.alliance !== this.sim.alliance) this.events.allianceChosen(plan.alliance);
  }

  private add(plan: AutoPlan): void {
    const named = { ...plan, name: this.library.freeName(plan.name) };
    this.library.save(named);
    this.editor.selected = named.points.length - 1;
    this.open(named);
  }

  private remove(): void {
    this.library.remove(this.plan.id);
    if (!this.library.plans.length) {
      const { alliance } = this.plan;
      this.library.save(this.example(EXAMPLE_AUTOS[0](alliance, this.sim.you.values.length), alliance));
    }
    this.open(this.library.plans[0]!);
  }

  private async read(file: File): Promise<void> {
    const result = file.size > 1_000_000 ? { problem: 'That file is too big to be an auto.' } : fromFile(await file.text(), this.season.name);
    if ('problem' in result) {
      this.view.say(result.problem);
      return;
    }
    this.add(result.plan);
    this.view.say(result.warning ?? `Opened ${this.plan.name}.`);
  }

  // ---- watching it

  /** Sets the robot down at the start again. */
  private restart(): void {
    this.run = { ...startAuto(this.sim, this.season, this.plan, NO_ERRORS, 1, true), outcome: null };
    this.trail = [];
    this.stale = false;
    this.events.showRobots([]);
    this.view.setOutcome('');
    this.compare.setSimulated(null);
  }

  tick(seconds: number): Frame {
    if (this.stale && !this.canvas.dragging) this.restart();
    const { run, player } = this;
    if (!run) return this.sim.frame;
    player.tick(Math.min(seconds, 0.1));
    if (player.playing || player.time > 0) this.play(run, player);
    const { time } = player;
    this.bar.setTime(time);
    const { match } = run;
    const planned = this.timeline.poseAt(time);
    this.events.ghost(this.stale ? null : planned);
    const seen = match.recording.times.length > 1 && time <= match.time ? match.recording.at(time) : this.sim.frame;
    this.canvas.overlay = {
      planned, actual: this.stale ? null : seen.robots[0]!.pose,
      trail: this.stale ? [] : this.trail, ends: this.goals ? this.outcomes.map((o) => ({ at: o.end, good: !misses(o, this.goals!).length })) : [],
    };
    this.canvas.draw();
    return seen;
  }

  /** Runs the physics up to the player's time. What already happened comes from the recording. */
  private play(run: NonNullable<AutoMode['run']>, player: Player): void {
    const { match, driver } = run;
    for (let i = 0; i < MOST_STEPS && match.time < player.time; i++) {
      match.step();
      const { x, y } = this.sim.you.pose;
      const last = this.trail.at(-1);
      if (!last || Math.hypot(last[0] - x, last[1] - y) > 0.5) this.trail.push([x, y]);
      if (!run.outcome && (isSettled(match, driver, this.sim) || match.time >= MATCH.autoSeconds)) this.finish(run);
    }
    if (match.time < player.time) player.time = match.time;
  }

  private finish(run: NonNullable<AutoMode['run']>): void {
    const outcome = outcomeOf(run.match, run.driver, this.sim);
    run.outcome = outcome;
    this.compare.setSimulated(movedFrom(startOf(this.plan), outcome.end));
    const did: string[] = [outcome.leave && 'left the wall', outcome.tips > 0 && `tipped the hive ${outcome.tips === 1 ? 'once' : `${outcome.tips} times`}`, outcome.parked && 'parked'].filter((d) => d !== false);
    const list = did.length < 2 ? did.join() : `${did.slice(0, -1).join(', ')} and ${did.at(-1)}`;
    const seconds = run.driver.finishedAt;
    this.view.setOutcome(`${did.length ? `The robot ${list}` : 'The robot scored nothing'}: ${outcome.points} points. ${seconds === null ? 'It ran out of time.' : `It was done after ${seconds.toFixed(1)} seconds.`}`);
    if (!this.goalsAreYours) {
      this.goals = goalsFrom(outcome);
      this.view.setGoals(this.goals);
    }
  }

  // ---- how often it works

  private runMany(): void {
    this.stopMany();
    this.clearOutcomes();
    this.view.setRunning(0, RUNS);
    const jobs = Array.from({ length: RUNS }, (_, i) => ({ plan: this.plan, seed: i + 1, errors: this.errors }));
    this.work = startWork('auto', jobs, this.sim.you.values, {
      progress: (done) => {
        this.outcomes = this.work?.results.filter((r) => r !== undefined) ?? [];
        this.view.setRunning(done, RUNS);
        this.showOutcomes(true);
      },
      finished: (results) => {
        this.outcomes = results;
        this.work = null;
        this.view.setRunning(null, RUNS);
        this.showOutcomes();
      },
      failed: (problem) => {
        this.work = null;
        this.view.setRunning(null, RUNS);
        this.view.say(`The runs stopped: ${problem}`);
      },
    });
  }

  private stopMany(): void {
    this.work?.cancel();
    this.work = null;
    this.view?.setRunning(null, RUNS);
  }

  private clearOutcomes(): void {
    this.outcomes = [];
    this.view.showSummary(null);
  }

  private showOutcomes(partial = false): void {
    if (!this.outcomes.length) return;
    // Until you choose, a run has to do what most runs do.
    if (!this.goals || (!this.goalsAreYours && !this.run?.outcome)) {
      this.goals = usualGoals(this.outcomes);
      this.view.setGoals(this.goals);
    }
    this.view.showSummary(summarize(this.outcomes, this.goals), partial);
  }

  get status(): Status {
    const score = this.run?.match.score() ?? this.sim.game.score(this.sim.onField);
    return { score, clock: { time: `0:${String(Math.max(0, Math.ceil(MATCH.autoSeconds - this.player.time))).padStart(2, '0')}`, phase: 'Autonomous' } };
  }

  reset(): void {
    this.player.load(MATCH.autoSeconds, false);
    this.stale = true;
  }
  place(): null {
    return null;
  }
  enterNectar(): null {
    return null;
  }
  robotChanged(): void {
    this.stale = true;
    this.planChanged();
  }
}

/** The best result that at least a third of the runs reached. */
function usualGoals(outcomes: readonly Outcome[]): Goals {
  const often = (reached: (o: Outcome) => boolean) => outcomes.filter(reached).length >= outcomes.length / 3;
  let tips = 0;
  while (tips < 9 && often((o) => o.tips > tips)) tips += 1;
  return { leave: often((o) => o.leave), tips, park: often((o) => o.parked) };
}
