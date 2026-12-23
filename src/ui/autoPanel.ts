import { isSmooth, type PlanEditor } from '../auto/editor';
import { describe, type Action, type AutoPlan, type Timeline } from '../auto/plan';
import type { ErrorSizes, Goals, Summary } from '../auto/trials';
import { button, el, text } from './dom';
import { number, select } from './form';

export interface AutoPanelEvents {
  open(id: string): void;
  create(): void;
  example(name: string): void;
  duplicate(): void;
  mirror(): void;
  remove(): void;
  rename(name: string): void;
  download(): void;
  read(file: File): void;
  runMany(): void;
  stopMany(): void;
  goals(goals: Goals): void;
  errors(sizes: ErrorSizes): void;
}

const NEW_ACTIONS: readonly (readonly [string, string, Action])[] = [
  ['launch', 'Launch', { kind: 'launch', count: 4 }],
  ['on', 'Intake on', { kind: 'intake', on: true }],
  ['off', 'Intake off', { kind: 'intake', on: false }],
  ['wait', 'Wait', { kind: 'wait', seconds: 1 }],
  ['pollen', 'Place pollen', { kind: 'place', ball: 'pollen', count: 1 }],
  ['nectar', 'Place nectar', { kind: 'place', ball: 'nectar', count: 1 }],
];

/** Everything around the path: the list of autos, the selected point, warnings and the success rate. */
export class AutoPanel {
  readonly node = el('section', 'panel mode-panel auto');
  /** Other parts of the app add their own sections here. */
  readonly extra = el('div', 'form');
  private readonly list = select<string>('', [], '', (id) => this.events.open(id));
  private readonly name = el('input');
  private readonly undo: HTMLButtonElement;
  private readonly redo: HTMLButtonElement;
  private readonly warnings = el('ul', 'warnings');
  private readonly pointBox = el('div', 'form point');
  private readonly outcome = text('p', '', 'outcome');
  private readonly rate = el('div', 'form');
  private readonly note = text('p', '', 'hint');
  private readonly goalFields;
  private readonly runButton: HTMLButtonElement;
  private readonly errorBox = el('details');
  private running = false;
  private goals: Goals = { leave: true, tips: 0, park: false };

  constructor(private readonly editor: PlanEditor, private readonly events: AutoPanelEvents, canvas: HTMLElement, player: HTMLElement, timeline: HTMLElement, errors: ErrorSizes, examples: readonly string[]) {
    this.node.setAttribute('aria-label', 'Autonomous');
    this.list.list.ariaLabel = 'Saved autos';
    const files = el('input');
    files.type = 'file';
    files.accept = '.json,application/json';
    files.hidden = true;
    files.addEventListener('change', () => {
      const file = files.files?.[0];
      if (file) events.read(file);
      files.value = '';
    });
    this.name.type = 'text';
    this.name.maxLength = 40;
    this.name.ariaLabel = 'Name of this auto';
    this.name.addEventListener('change', () => events.rename(this.name.value));
    const top = el('div', 'row head');
    const add = el('select', 'add');
    add.ariaLabel = 'Add an auto';
    add.append(new Option('Add', ''), new Option('Empty auto', 'new'), ...examples.map((name) => new Option(name, `example ${name}`)));
    add.addEventListener('change', () => {
      const chosen = add.value;
      add.value = '';
      if (chosen === 'new') events.create();
      else if (chosen) events.example(chosen.slice(8));
    });
    top.append(this.list.node, add, button('Open file', () => files.click()), files);
    this.undo = button('Undo', () => editor.undo());
    this.redo = button('Redo', () => editor.redo());
    const tools = el('div', 'row head');
    tools.append(this.name, this.undo, this.redo);
    const whole = el('div', 'row');
    whole.append(button('Copy', () => events.duplicate()), button('Mirror', () => events.mirror()), button('Save file', () => events.download()), button('Delete auto', () => events.remove()));

    this.runButton = button('Run 100 times', () => (this.running ? events.stopMany() : events.runMany()));
    this.runButton.className = 'primary';
    const tell = () => events.goals({ ...this.goals });
    this.goalFields = {
      leave: check('Leave the wall', (on) => { this.goals.leave = on; tell(); }),
      park: check('Park', (on) => { this.goals.park = on; tell(); }),
      tips: number('Hive tips, at least', '', 0, { min: 0, max: 9, step: 1 }, (v) => { this.goals.tips = Math.round(v); tell(); }),
    };
    const goalRow = el('div', 'goals');
    goalRow.append(this.goalFields.leave.node, this.goalFields.park.node, this.goalFields.tips.node);
    const sizes = { ...errors };
    const size = (key: keyof ErrorSizes, label: string, unit: string, max: number, step: number) =>
      number(label, unit, sizes[key], { min: 0, max, step }, (v) => { sizes[key] = v; events.errors({ ...sizes }); }).node;
    this.errorBox.append(
      text('summary', 'Size of the random errors'),
      text('p', 'These are guesses until you measure your robot. About two thirds of runs stay within them.', 'hint'),
      size('start', 'Set down wrong by', 'in', 6, 0.1), size('startHeading', 'Turned wrong by', '°', 20, 0.5),
      size('lowestBattery', 'Emptiest battery', '%', 100, 5), size('slip', 'Wheel slip', '%', 30, 0.5), size('headingDrift', 'Heading drift in auto', '°', 45, 0.5),
    );
    const chance = el('div', 'form');
    chance.append(text('h3', 'How often does it work?'), text('p', 'A run works when it reaches all of these:', 'hint'), goalRow, this.runButton, this.rate, this.errorBox);
    this.warnings.setAttribute('aria-live', 'polite');
    this.outcome.setAttribute('role', 'status');
    this.node.append(top, tools, this.note, canvas, player, timeline, this.outcome, this.warnings, this.pointBox, whole, chance, this.extra);
    this.showSummary(null);
  }

  /** Shows a short message until the next change. */
  say(message: string): void {
    this.note.textContent = message;
  }

  showLibrary(plans: readonly AutoPlan[], current: AutoPlan): void {
    this.list.setOptions(plans.map((p) => [p.id, `${p.name} (${p.alliance})`] as const), current.id);
    if (document.activeElement !== this.name) this.name.value = current.name;
  }

  setGoals(goals: Goals): void {
    this.goals = { ...goals };
    this.goalFields.leave.set(goals.leave);
    this.goalFields.park.set(goals.park);
    this.goalFields.tips.set(goals.tips);
  }

  show(timeline: Timeline, warnings: readonly string[]): void {
    this.undo.disabled = !this.editor.canUndo;
    this.redo.disabled = !this.editor.canRedo;
    this.warnings.replaceChildren(...warnings.map((w) => text('li', w)));
    this.showPoint(timeline);
  }

  setOutcome(message: string): void {
    if (this.outcome.textContent !== message) this.outcome.textContent = message;
  }

  setRunning(done: number | null, total: number): void {
    this.running = done !== null;
    this.runButton.textContent = this.running ? `Stop (${done} of ${total})` : `Run ${total} times`;
  }

  showSummary(summary: Summary | null, partial = false): void {
    if (!summary) {
      this.rate.replaceChildren();
      return;
    }
    const { runs, worked, averagePoints, reasons } = summary;
    const list = el('ul', 'log');
    for (const { reason, count } of reasons) list.append(text('li', `${reason}: ${count} of ${runs}`));
    this.rate.replaceChildren(
      text('p', `${Math.round((100 * worked) / Math.max(1, runs))}%`, 'big'),
      text('p', `Worked in ${worked} of ${runs} runs${partial ? ' so far' : ''}, for ${averagePoints.toFixed(1)} points on average. Green circles on the field are runs that worked, and red crosses are runs that did not.`),
      list,
    );
  }

  private showPoint(timeline: Timeline): void {
    // Everything is made again, so give the keyboard back to the control that had it.
    const controls = () => [...this.pointBox.querySelectorAll<HTMLElement>('input, select, button')];
    const focused = controls().indexOf(document.activeElement as HTMLElement);
    const { editor } = this;
    const { plan, selected } = editor;
    const p = editor.point;
    const last = plan.points.length - 1;
    const which = select('Point', plan.points.map((_, i) => [String(i), i ? `Point ${i}${i === last ? ' (end)' : ''}` : 'Start'] as const), String(selected), (v) => editor.select(Number(v)));
    const limits = { min: -80, max: 80, step: 0.5 };
    const grid = el('div', 'grid');
    grid.append(
      which.node,
      number('Heading', '°', p.headingDegrees, { min: -360, max: 360, step: 5 }, (v) => editor.turn(selected, v)).node,
      number('x', 'in', p.x, limits, (v) => editor.move(selected, v, p.y)).node,
      number('y', 'in', p.y, limits, (v) => editor.move(selected, p.x, v)).node,
    );
    if (selected) grid.append(number('Power to get here', '%', p.power, { min: 10, max: 100, step: 5 }, (v) => editor.setPower(selected, v)).node);
    const buttons = el('div', 'row');
    const smooth = button(isSmooth(p) ? 'Smooth curve on' : 'Smooth curve', () => (isSmooth(p) ? editor.straighten(selected) : editor.smooth(selected)));
    smooth.ariaPressed = String(isSmooth(p));
    const straight = button('Straighten', () => editor.straighten(selected));
    straight.disabled = !p.before && !p.after;
    const remove = button('Delete point', () => editor.remove(selected));
    remove.disabled = selected === 0;
    if (selected && selected < last) buttons.append(smooth);
    buttons.append(straight, remove);

    const actions = el('ol', 'actions');
    p.actions.forEach((action, at) => actions.append(this.actionRow(action, at)));
    const add = el('select');
    add.ariaLabel = 'Add something to do here';
    add.add(new Option('Add something to do here', ''));
    for (const [id, name] of NEW_ACTIONS) add.add(new Option(name, id));
    add.addEventListener('change', () => {
      const chosen = NEW_ACTIONS.find(([id]) => id === add.value);
      if (chosen) editor.addAction(selected, structuredClone(chosen[2]));
    });
    const arrives = timeline.blocks.find((b) => b.kind === 'drive' && b.point >= selected)?.end;
    this.pointBox.replaceChildren(grid, buttons, actions, add);
    if (selected === last && arrives !== undefined) this.pointBox.append(text('p', `The plan ends after ${timeline.length.toFixed(1)} seconds.`, 'hint'));
    if (focused >= 0) controls()[focused]?.focus();
  }

  private actionRow(action: Action, at: number): HTMLElement {
    const { editor } = this;
    const { selected } = editor;
    const row = el('li', 'field');
    const change = (next: Action) => editor.setAction(selected, at, next);
    if (action.kind === 'wait') row.append(number('Wait', 's', action.seconds, { min: 0, max: 30, step: 0.1 }, (seconds) => change({ ...action, seconds })).node);
    else if (action.kind === 'intake') row.append(text('span', describe(action)));
    else row.append(number(action.kind === 'launch' ? 'Launch' : `Place ${action.ball}`, 'balls', action.count, { min: 1, max: 10, step: 1 }, (count) => change({ ...action, count: Math.round(count) })).node);
    const remove = button('Remove', () => editor.removeAction(selected, at));
    remove.ariaLabel = `Remove: ${describe(action)}`;
    row.append(remove);
    return row;
  }
}

function check(label: string, change: (on: boolean) => void) {
  const node = el('label', 'check');
  const box = el('input');
  box.type = 'checkbox';
  box.addEventListener('change', () => change(box.checked));
  node.append(box, text('span', label));
  return { node, set: (on: boolean) => { box.checked = on; } };
}
