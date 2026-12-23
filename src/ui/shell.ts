import type { ViewName } from '../camera/views';
import type { CheckResult } from '../field/check';
import { centimeters, inches } from '../measure/distance';
import type { MeasureState } from '../measure/tool';

const VIEWS: readonly [ViewName, string][] = [
  ['driver-red', 'Red driver'],
  ['driver-blue', 'Blue driver'],
  ['top', 'Top'],
  ['chase', 'Chase'],
  ['free', 'Free'],
];

export interface ShellEvents {
  view(name: ViewName): void;
  measure(on: boolean): void;
}

/** Everything on the page except the 3D canvas. */
export class Shell {
  readonly stage = el('div', 'stage');
  readonly distance = el('div', 'distance');
  private readonly status = el('div', 'status');
  private readonly measurePanel = el('section', 'panel measure');
  private readonly checksPanel = el('section', 'panel checks');
  private readonly viewButtons = new Map<ViewName, HTMLButtonElement>();
  private readonly measureButton = button('Measure');
  private readonly checksButton = button('Manual check');

  constructor(root: HTMLElement, private readonly events: ShellEvents) {
    this.distance.hidden = true;
    this.measurePanel.hidden = true;
    this.measurePanel.setAttribute('aria-live', 'polite');
    this.checksPanel.hidden = true;
    this.stage.append(this.distance);

    const views = el('div', 'group');
    views.setAttribute('role', 'group');
    views.setAttribute('aria-label', 'Camera');
    for (const [name, label] of VIEWS) {
      const b = button(label);
      b.addEventListener('click', () => this.events.view(name));
      this.viewButtons.set(name, b);
      views.append(b);
    }
    const tools = el('div', 'group');
    tools.append(this.measureButton, this.checksButton);
    this.measureButton.addEventListener('click', () => this.events.measure(this.measureButton.ariaPressed !== 'true'));
    this.checksButton.addEventListener('click', () => this.toggleChecks());
    const bar = el('nav', 'bar');
    bar.append(views, tools);

    root.append(this.stage, bar, this.measurePanel, this.status, this.checksPanel);
    this.showMeasurement({ start: null, end: null, open: false, result: null });
  }

  setView(name: ViewName): void {
    for (const [key, b] of this.viewButtons) b.ariaPressed = String(key === name);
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
    const close = button('Close');
    close.addEventListener('click', () => this.toggleChecks(false));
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

  toggleChecks(on = this.checksPanel.hidden): void {
    this.checksPanel.hidden = !on;
    this.checksButton.ariaPressed = String(on);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function text<K extends keyof HTMLElementTagNameMap>(tag: K, content: string, className = ''): HTMLElementTagNameMap[K] {
  const node = el(tag, className);
  node.textContent = content;
  return node;
}

function button(label: string): HTMLButtonElement {
  const b = text('button', label);
  b.type = 'button';
  b.ariaPressed = 'false';
  return b;
}
