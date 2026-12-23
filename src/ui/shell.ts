import type { ViewName } from '../camera/views';
import type { CheckResult } from '../field/check';
import { centimeters, inches } from '../measure/distance';
import type { MeasureState } from '../measure/tool';
import type { ModeName } from '../modes/mode';
import { button, choice, el, text } from './dom';

const VIEWS: readonly [ViewName, string][] = [
  ['driver-red', 'Red driver'],
  ['driver-blue', 'Blue driver'],
  ['top', 'Top'],
  ['chase', 'Chase'],
  ['free', 'Free'],
];

const MODES: readonly [ModeName, string][] = [
  ['drive', 'Drive'],
  ['match', 'Match'],
  ['auto', 'Auto'],
  ['practice', 'Practice'],
];

export interface ShellEvents {
  mode(name: ModeName): void;
  view(name: ViewName): void;
  measure(on: boolean): void;
  /** Panels opened or closed, so `covered` changed. */
  layout(): void;
}

/** Panels that share the right side. Only one is open at a time. */
export type SidePanel = 'robot' | 'checks';

/** Everything on the page except the 3D canvas. */
export class Shell {
  readonly stage = el('div', 'stage');
  readonly distance = el('div', 'distance');
  private readonly status = el('div', 'status');
  private readonly measurePanel = el('section', 'panel measure');
  private readonly checksPanel = el('section', 'panel side');
  private readonly views = choice('Camera', VIEWS, (name) => this.events.view(name));
  private readonly modes = choice('What to do', MODES, (name) => this.events.mode(name));
  /** The current mode's panel. */
  private left: HTMLElement | null = null;
  private readonly leftColumn = el('div', 'left-column');
  private readonly measureButton = button('Measure');
  private readonly sides: Record<SidePanel, { panel: HTMLElement; button: HTMLButtonElement }>;

  constructor(private readonly root: HTMLElement, private readonly events: ShellEvents, robotPanel: HTMLElement, private readonly dashboard: HTMLElement, scoreboard: HTMLElement) {
    this.distance.hidden = true;
    this.measurePanel.hidden = true;
    this.measurePanel.setAttribute('aria-live', 'polite');
    this.checksPanel.hidden = true;
    this.stage.append(this.distance);

    this.sides = {
      robot: { panel: robotPanel, button: button('Robot', () => this.toggleSide('robot')) },
      checks: { panel: this.checksPanel, button: button('Manual check', () => this.toggleSide('checks')) },
    };
    const tools = el('div', 'group');
    tools.append(this.sides.robot.button, this.measureButton, this.sides.checks.button);
    for (const b of tools.children) b.ariaPressed = 'false';
    this.measureButton.addEventListener('click', () => this.events.measure(this.measureButton.ariaPressed !== 'true'));
    const bar = el('nav', 'bar');
    bar.append(this.modes.node, this.views.node, tools);

    const column = el('div', 'column');
    column.append(scoreboard, dashboard);
    this.leftColumn.append(bar);
    root.append(this.stage, this.leftColumn, this.measurePanel, this.status, column, robotPanel, this.checksPanel);
    this.showMeasurement({ start: null, end: null, open: false, result: null });
    // A button clicked with the mouse keeps the keyboard, and then Space would press it again instead of launching.
    root.addEventListener('click', (e) => { if (e.detail > 0) (e.target as Element).closest<HTMLElement>('button')?.blur(); });
  }

  /** Shows this mode's panel on the left. */
  setMode(name: ModeName, panel: HTMLElement | null): void {
    this.modes.set(name);
    this.left?.remove();
    this.left = panel;
    if (panel) this.leftColumn.append(panel);
    this.root.classList.toggle('left-open', panel !== null);
    this.root.dataset.mode = name;
    this.events.layout();
  }

  setView(name: ViewName): void {
    this.views.set(name);
  }

  setMeasuring(on: boolean): void {
    this.measureButton.ariaPressed = String(on);
    this.measurePanel.hidden = !on;
    this.stage.classList.toggle('measuring', on);
  }

  setStatus(text: string): void {
    this.status.textContent = text;
  }

  showMeasurement({ start, end, open, result }: MeasureState): void {
    const title = el('h2');
    if (!start) {
      title.textContent = 'Measure a distance';
      this.measurePanel.replaceChildren(title, text('p', 'Click a point to start. White dots and corners snap. Hold Alt to turn snapping off.'));
      return;
    }
    title.textContent = end ? `${start.label} to ${end.label}` : `From ${start.label}`;
    if (!result) {
      this.measurePanel.replaceChildren(title, text('p', 'Click a second point.'));
      return;
    }
    const list = el('dl');
    const rows: [string, string][] = [
      ['Metric', `${centimeters(result.straight)} cm`],
      ['Along the floor', `${inches(result.floor)} in`],
      ['Left to right (x)', `${inches(result.dx)} in`],
      ['Audience to far (y)', `${inches(result.dy)} in`],
      ['Height (z)', `${inches(result.dz)} in`],
    ];
    for (const [k, v] of rows) list.append(text('dt', k), text('dd', v));
    this.measurePanel.replaceChildren(title, text('p', `${inches(result.straight)} in`, 'big'), list);
    if (!open) this.measurePanel.append(text('p', 'Click again to start over. Esc clears.'));
  }

  showChecks(results: readonly CheckResult[], rulesVersion: string): void {
    const count = (s: CheckResult['status']) => results.filter((r) => r.status === s).length;
    const wrong = count('wrong');
    const cad = count('follows-cad');
    const header = el('header');
    const close = button('Close', () => this.toggleSide('checks', false));
    header.append(
      text('h2', 'Manual check'), close,
      text('p', `${count('match')} of ${results.length} match the manual.`
        + (cad ? ` ${cad} follow FIRST's CAD instead.` : '')
        + (wrong ? ` ${wrong} are wrong.` : '')),
      text('p', rulesVersion),
    );
    const scroll = el('div', 'scroll');
    scroll.tabIndex = 0;
    for (const group of new Set(results.map((r) => r.check.group))) {
      const table = el('table');
      table.append(text('caption', group));
      const head = el('tr');
      head.append(text('th', 'Measurement'), text('th', 'Manual', 'n'), text('th', 'Model', 'n'));
      table.append(head);
      for (const { check, measured, status } of results.filter((r) => r.check.group === group)) {
        const row = el('tr');
        const name = text('td', check.name);
        name.append(text('small', status === 'follows-cad' ? check.cad!.note : `Manual ${check.source}`));
        const show = (v: number) => (check.unit === 'count' ? String(v) : check.unit === 'deg' ? `${v.toFixed(1)}°` : inches(v));
        const model = text('td', show(measured), `n ${status}`);
        model.title = { match: 'Matches the manual', 'follows-cad': 'Follows the official CAD', wrong: 'Does not match' }[status];
        row.append(name, text('td', show(check.manual), 'n'), model);
        table.append(row);
      }
      scroll.append(table);
    }
    this.checksPanel.replaceChildren(header, scroll);
  }

  toggleSide(name: SidePanel, on = Boolean(this.sides[name].panel.hidden)): void {
    for (const [key, side] of Object.entries(this.sides)) {
      const open = on && key === name;
      side.panel.hidden = !open;
      side.button.ariaPressed = String(open);
    }
    this.root.classList.toggle('side-open', on);
    this.events.layout();
  }

  /** How much of the left side the mode's panel hides, in pixels. */
  get coveredLeft(): number {
    if (!this.left || this.root.clientWidth <= 720) return 0;
    return this.left.getBoundingClientRect().right - this.root.getBoundingClientRect().left;
  }

  /** How much of the right side panels hide, in pixels. On a narrow window they sit over the bottom instead. */
  get covered(): number {
    if (this.root.clientWidth <= 720) return 0;
    const lefts = [this.dashboard, ...Object.values(this.sides).map((s) => s.panel)]
      .filter((p) => p.offsetWidth > 0)
      .map((p) => p.getBoundingClientRect().left);
    return this.root.getBoundingClientRect().right - Math.min(...lefts, this.root.getBoundingClientRect().right);
  }
}
