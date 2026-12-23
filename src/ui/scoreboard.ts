import type { Status } from '../modes/mode';
import { LINES, type LineId } from '../season';
import type { Alliance } from '../season/types';
import { button, el, text } from './dom';

/** Lines that only change in a match, because they need the clock. */
const NEEDS_CLOCK: readonly LineId[] = ['leave', 'parkAuto', 'fouls'];

/** The score if the match ended now, in the middle at the top. */
export class Scoreboard {
  readonly node = el('section', 'panel scoreboard');
  private readonly totals = { red: text('b', '0'), blue: text('b', '0') };
  private readonly cells = new Map<LineId, Record<Alliance, HTMLElement> & { row: HTMLElement }>();
  private readonly time = text('b', '', 'time');
  private readonly phase = text('small', '');
  private readonly clock = el('div', 'clock');
  private readonly details = el('table');

  constructor() {
    this.node.setAttribute('aria-label', 'Score if the match ended now');
    const total = (a: Alliance, name: string) => {
      const side = el('div', `total ${a}`);
      side.append(text('small', name), this.totals[a]);
      return side;
    };
    const more = button('Details', () => {
      this.details.hidden = !this.details.hidden;
      more.ariaExpanded = String(!this.details.hidden);
    });
    more.ariaExpanded = 'false';
    this.details.hidden = true;
    this.clock.append(this.time, this.phase);
    this.clock.hidden = true;
    const top = el('div', 'totals');
    top.append(total('red', 'Red'), more, total('blue', 'Blue'));
    this.details.append(text('caption', 'Points if the match ended now'));
    for (const id of Object.keys(LINES) as LineId[]) {
      const row = el('tr');
      const cells = { red: text('td', '0'), blue: text('td', '0'), row };
      row.hidden = NEEDS_CLOCK.includes(id);
      const name = text('th', LINES[id]);
      name.scope = 'row';
      row.append(cells.red, name, cells.blue);
      this.details.append(row);
      this.cells.set(id, cells);
    }
    this.node.append(this.clock, top, this.details);
  }

  update({ score, clock }: Status): void {
    this.clock.hidden = !clock;
    for (const id of NEEDS_CLOCK) this.cells.get(id)!.row.hidden = !clock;
    if (clock) {
      set(this.time, clock.time);
      set(this.phase, clock.phase);
    }
    for (const a of ['red', 'blue'] as const) {
      const side = score[a];
      if (typeof side === 'number') {
        set(this.totals[a], String(side));
        continue;
      }
      set(this.totals[a], String(side.total));
      for (const { id, count, points } of side.lines) {
        const cell = this.cells.get(id)?.[a];
        if (cell) set(cell, count ? `${points}` : '0');
      }
    }
  }
}

function set(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}
