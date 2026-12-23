import type { Calibration, TestDrive } from '../drive/calibrate';
import { problemWith, ROBOT_FIELDS, sourceOf, stillPlaceholders, type FieldInfo, type RobotKey, type RobotProfile } from '../robot/profile';
import { ROBOTS } from '../season';
import { button, el, text } from './dom';

export interface RobotPanelEvents {
  enter(key: RobotKey, value: number): void;
  clear(key: RobotKey): void;
  /** Start from another robot. An empty id means plain placeholders. */
  choose(id: string): void;
  close(): void;
}

const GROUPS: readonly [FieldInfo['kind'], string, string][] = [
  ['measure', 'Driving', 'Measure each one about three times on field tiles, with a full battery.'],
  ['size', 'Size', ''],
  ['guess', 'Guesses', 'Fine to leave alone until something feels wrong.'],
  ['setting', 'Settings', ''],
  ['intake', 'Intake', ''],
  ['launcher', 'Launcher', 'The arc on the field shows where the next ball would go.'],
  ['placer', 'Flower placer', 'Drops balls into a flower in front of the robot.'],
  ['balls', 'Balls and hives', 'The weights are what AndyMark lists for the official balls. Nobody publishes the other two.'],
];

/** The calibration screen: numbers from the real robot next to what the simulator does with them. */
export class RobotPanel {
  readonly node = el('section', 'panel side robot');
  private readonly summary = text('p', '');
  private readonly notes = el('ul', 'notes');
  private readonly rows = new Map<RobotKey, { input: HTMLInputElement | HTMLSelectElement; tag: HTMLElement; undo: HTMLButtonElement; source: HTMLElement; problem: HTMLElement; result: HTMLElement | null }>();
  private profile: RobotProfile | null = null;
  private readonly base = el('select');
  private readonly about = text('small', '');

  constructor(private readonly events: RobotPanelEvents) {
    this.node.hidden = true;
    const header = el('header');
    header.append(text('h2', 'Robot'), button('Close', () => this.events.close()), this.pickRobot(), this.summary, this.notes);
    this.notes.setAttribute('aria-live', 'polite');
    const scroll = el('div', 'scroll');
    for (const [kind, title, about] of GROUPS) {
      const table = el('table');
      const caption = text('caption', title);
      if (about) caption.append(text('small', about));
      table.append(caption);
      if (kind === 'measure') {
        const head = el('tr');
        head.append(text('th', 'Measurement'), text('th', 'Your robot', 'n'), text('th', 'Simulator', 'n'));
        table.append(head);
      }
      for (const info of ROBOT_FIELDS.filter((f) => f.kind === kind)) table.append(this.row(info));
      scroll.append(table);
    }
    this.node.append(header, scroll);
  }

  show(profile: RobotProfile, { notes }: Calibration, driven: TestDrive, warnings: readonly string[]): void {
    this.profile = profile;
    const left = stillPlaceholders(profile).length;
    this.summary.textContent = left
      ? `${left} of ${ROBOT_FIELDS.filter((f) => f.kind === 'measure').length} driving numbers have not been measured on your robot.`
      : 'Every driving number has been entered.';
    this.base.value = profile.base?.id ?? '';
    this.about.textContent = profile.base?.about ?? 'Made-up numbers for a typical robot.';
    this.notes.replaceChildren(...[...notes, ...warnings].map((n) => text('li', n)));
    for (const { key, kind, unit } of ROBOT_FIELDS) {
      const { input, tag, undo, source, problem, result } = this.rows.get(key)!;
      const entered = profile.entered[key] !== undefined;
      input.value = String(profile.values[key]);
      input.ariaInvalid = 'false';
      problem.textContent = '';
      const origin = sourceOf(profile, key);
      tag.textContent = kind === 'setting' ? '' : entered ? (kind === 'measure' ? 'Measured' : 'Entered')
        : origin ? origin.tag : kind === 'guess' || kind === 'balls' ? 'Guess' : 'Placeholder';
      tag.classList.toggle('entered', entered || origin?.tag === 'Published' || origin?.tag === 'Team data');
      source.textContent = origin?.from ?? '';
      undo.hidden = !entered;
      if (result) {
        const value = driven[key as keyof TestDrive];
        const off = Math.abs(value / profile.values[key] - 1);
        result.textContent = `${value.toFixed(value < 10 ? 2 : 1)} ${unit}`;
        result.className = `n ${off <= 0.1 ? 'match' : 'wrong'}`;
        result.title = off <= 0.1 ? 'Within 10% of your number' : 'More than 10% away from your number';
      }
    }
  }

  private pickRobot(): HTMLElement {
    const row = el('div', 'base');
    const label = text('label', 'Start from');
    this.base.id = 'robot-base';
    label.htmlFor = this.base.id;
    this.base.append(...ROBOTS.map((r) => new Option(r.name, r.id)), new Option('Placeholder robot', ''));
    this.base.addEventListener('change', () => this.events.choose(this.base.value));
    row.append(label, this.base, this.about);
    return row;
  }

  private row(info: FieldInfo): HTMLTableRowElement {
    const row = el('tr');
    const name = el('td');
    const label = text('label', info.label);
    const input = info.options ? el('select') : el('input');
    input.id = `robot-${info.key}`;
    label.htmlFor = input.id;
    if (input instanceof HTMLSelectElement) input.append(...info.options!.map((name, i) => new Option(name, String(i))));
    else {
      input.type = 'number';
      input.step = info.whole ? '1' : 'any';
      input.min = String(info.min);
      input.max = String(info.max);
      input.inputMode = info.whole ? 'numeric' : 'decimal';
    }
    const tag = text('span', '', 'tag');
    const undo = button('Undo', () => this.events.clear(info.key));
    undo.className = 'link';
    undo.ariaLabel = `Undo ${info.label}`;
    const source = text('small', '', 'source');
    const problem = text('small', '', 'problem');
    problem.id = `${input.id}-problem`;
    problem.setAttribute('role', 'alert');
    input.setAttribute('aria-describedby', problem.id);
    const state = el('div', 'state');
    state.append(tag, undo);
    name.append(label, state);
    if (info.hint) name.append(text('small', info.hint));
    name.append(source, problem);

    // Browsers report no change when someone types the number that was already there,
    // but entering a measurement that equals the placeholder still counts.
    let typed = false;
    const commit = () => {
      if (!typed) return;
      typed = false;
      const value = input.value.trim() === '' ? Number.NaN : Number(input.value);
      const wrong = this.profile && problemWith(info.key, value, this.profile);
      if (wrong) {
        problem.textContent = wrong;
        input.ariaInvalid = 'true';
      } else this.events.enter(info.key, value);
    };
    input.addEventListener('input', () => { typed = true; });
    input.addEventListener('change', commit);
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter' && !info.options) input.blur(); });

    const entry = el('td', 'n');
    entry.append(input);
    if (!info.options) entry.append(text('span', info.unit, 'unit'));
    const tested = info.kind === 'measure' && info.key !== 'weight';
    const result = info.kind === 'measure' ? el('td', 'n') : null;
    row.append(name, entry);
    if (result) row.append(result);
    this.rows.set(info.key, { input, tag, undo, source, problem, result: tested ? result : null });
    return row;
  }
}
