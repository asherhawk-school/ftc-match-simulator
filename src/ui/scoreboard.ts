import { LINES, type AllianceScore, type LineId } from '../season/biobuzz.scoring';
import type { Alliance } from '../season/types';
import { button, el, text } from './dom';

/** Lines that can change before there is a match clock. The rest come with stage 4. */
const LIVE: readonly LineId[] = ['tips', 'cell', 'flowers', 'bottomNectar', 'garden', 'parkEnd'];

/** The score if the match ended now, in the middle at the top. */
export class Scoreboard {
  readonly node = el('section', 'panel scoreboard');
  private readonly totals = { red: text('b', '0'), blue: text('b', '0') };
  private readonly cells = new Map<LineId, Record<Alliance, HTMLElement>>();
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
    const top = el('div', 'totals');
    top.append(total('red', 'Red'), more, total('blue', 'Blue'));
    this.details.append(text('caption', 'Points if the match ended now'));
    for (const id of LIVE) {
      const cells = { red: text('td', '0'), blue: text('td', '0') };
      const row = el('tr');
      const name = text('th', LINES[id]);
      name.scope = 'row';
      row.append(cells.red, name, cells.blue);
      this.details.append(row);
      this.cells.set(id, cells);
    }
    this.node.append(top, this.details);
  }

  update(score: Record<Alliance, AllianceScore>): void {
    for (const a of ['red', 'blue'] as const) {
      set(this.totals[a], String(score[a].total));
      for (const { id, count, points } of score[a].lines) {
        const cell = this.cells.get(id)?.[a];
        if (cell) set(cell, count ? `${points}` : '0');
      }
    }
  }
}

function set(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}
