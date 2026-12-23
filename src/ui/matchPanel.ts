import type { MatchResult } from '../match/match';
import { LINES, type LineId, type Penalty, type Skill } from '../season';
import type { Alliance } from '../season/types';
import { button, el, text } from './dom';
import { select } from './form';

export type AutoChoice = 'still' | 'computer' | `path:${string}`;
export interface MatchSetup {
  alliance: Alliance;
  station: '1' | '2';
  auto: AutoChoice;
  teleop: 'me' | 'itself';
  partner: Skill | 'none';
  opponents: Skill | 'none';
  second: 'nobody' | 'partner' | 'opponent';
  nectar: 'automatic' | 'me';
}

export interface MatchPanelEvents {
  start(): void;
  pause(): void;
  end(): void;
  watch(): void;
  again(): void;
}

const SKILLS = [['none', 'Nobody'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] as const;
const ALLIANCES = [['red', 'Red'], ['blue', 'Blue']] as const;
const BASIC_AUTOS: readonly (readonly [AutoChoice, string])[] = [['still', 'Stand still'], ['computer', 'Let the computer drive']];

/** Setting up a match, following it, and its results. */
export class MatchPanel {
  readonly node = el('section', 'panel mode-panel');
  readonly setup: MatchSetup = { alliance: 'red', station: '1', auto: 'computer', teleop: 'me', partner: 'medium', opponents: 'medium', second: 'nobody', nectar: 'automatic' };
  private readonly form = el('div', 'form');
  private readonly live = el('div', 'form');
  private readonly results = el('div', 'form');
  private readonly log = el('ul', 'log');
  private readonly pauseButton: HTMLButtonElement;
  private readonly alliance;
  private readonly auto;
  private readonly secondNote = text('p', '', 'hint');
  private shown = 0;

  constructor(private readonly events: MatchPanelEvents, player: HTMLElement) {
    this.node.setAttribute('aria-label', 'Match');
    const { setup } = this;
    this.alliance = select('Your alliance', ALLIANCES, setup.alliance, (v) => { setup.alliance = v; });
    this.auto = select('Your robot in auto', BASIC_AUTOS, setup.auto, (v) => { setup.auto = v; });
    const partner = select('Partner', SKILLS, setup.partner, (v) => { setup.partner = v; });
    const second = select('Second person', [['nobody', 'Nobody'], ['partner', 'Drives your partner'], ['opponent', 'Drives an opponent']], setup.second, (v) => {
      setup.second = v;
      partner.list.disabled = v === 'partner';
      this.secondNote.hidden = v === 'nobody';
    });
    this.secondNote.hidden = true;
    const start = button('Start match', () => events.start());
    start.className = 'primary';
    this.form.append(
      text('h2', 'Set up a match'),
      this.alliance.node,
      select('Your start', [['1', 'Side wall'], ['2', 'Back or front wall']], setup.station, (v) => { setup.station = v; }).node,
      this.auto.node,
      select('Driver control', [['me', 'I drive'], ['itself', 'My robot drives itself']], setup.teleop, (v) => { setup.teleop = v; }).node,
      partner.node,
      select('Opponents', SKILLS, setup.opponents, (v) => { setup.opponents = v; }).node,
      second.node, this.secondNote,
      select('Your nectar', [['automatic', 'Comes in by itself'], ['me', 'I bring it in with N or Y']], setup.nectar, (v) => { setup.nectar = v; }).node,
      start,
    );

    this.pauseButton = button('Pause', () => events.pause());
    const row = el('div', 'row');
    row.append(this.pauseButton, button('End match', () => events.end()));
    this.log.setAttribute('aria-live', 'polite');
    this.live.append(row, this.log);
    this.results.append(player);
    this.node.append(this.form, this.live, this.results);
    this.show('setup');
  }

  /** What the second person needs to plug in. */
  setControllers(count: number): void {
    const note = count === 0 ? 'Connect a controller and press a button on it. You use it, and the second person uses the keyboard.'
      : count === 1 ? 'You have the controller, and the second person has the keyboard. With two controllers you get one each.'
        : 'You have the first controller, and the second person has the other one.';
    if (this.secondNote.textContent !== note) this.secondNote.textContent = note;
  }

  setAutos(paths: readonly { id: string; name: string }[]): void {
    const options: (readonly [AutoChoice, string])[] = [...BASIC_AUTOS, ...paths.map(({ id, name }) => [`path:${id}`, `Auto: ${name}`] as const)];
    if (!options.some(([v]) => v === this.setup.auto)) this.setup.auto = 'computer';
    this.auto.setOptions(options, this.setup.auto);
  }

  setAlliance(alliance: Alliance): void {
    this.setup.alliance = alliance;
    this.alliance.set(alliance);
  }

  show(what: 'setup' | 'live' | 'results'): void {
    this.form.hidden = what !== 'setup';
    this.live.hidden = what !== 'live';
    this.results.hidden = what !== 'results';
    if (what === 'live') {
      this.log.replaceChildren();
      this.shown = 0;
      this.setPaused(false);
    }
  }

  setPaused(paused: boolean): void {
    this.pauseButton.textContent = paused ? 'Resume' : 'Pause';
  }

  /** Adds what happened since the last call, newest first. */
  follow(entries: readonly LogEntry[]): void {
    for (const entry of entries.slice(this.shown)) this.log.prepend(logLine(entry));
    this.shown = entries.length;
  }

  showResults({ score, ranking, penalties }: MatchResult, you: Alliance, player: HTMLElement): void {
    const difference = score.red.total - score.blue.total;
    const winner: Alliance | null = difference > 0 ? 'red' : difference < 0 ? 'blue' : null;
    const heading = winner === null ? 'Tie' : `${winner === you ? 'You win' : 'You lose'}, ${score[you].total} to ${score[you === 'red' ? 'blue' : 'red'].total}`;
    const table = el('table', 'results');
    const head = el('tr');
    head.append(text('th', ''), text('th', 'Red', 'red'), text('th', 'Blue', 'blue'));
    table.append(head);
    const row = (name: string, red: string, blue: string, strong = false) => {
      const tr = el('tr', strong ? 'strong' : '');
      const th = text('th', name);
      th.scope = 'row';
      tr.append(th, text('td', red), text('td', blue));
      table.append(tr);
    };
    for (const id of Object.keys(LINES) as LineId[]) {
      const points = (a: Alliance) => String(score[a].lines.find((l) => l.id === id)!.points);
      row(LINES[id], points('red'), points('blue'));
    }
    row('Total', String(score.red.total), String(score.blue.total), true);
    ranking.red.lines.forEach((line, i) => row(i ? `${line.name} ranking point` : 'Ranking points for the result', String(line.points), String(ranking.blue.lines[i]!.points)));
    row('Ranking points', String(ranking.red.total), String(ranking.blue.total), true);

    const list = el('ul', 'log');
    for (const p of penalties) list.append(logLine(foulEntry(p)));
    const buttons = el('div', 'row');
    buttons.append(button('Watch replay', () => this.events.watch()), button('New match', () => this.events.again()));
    this.results.replaceChildren(text('h2', heading), buttons, player, table);
    if (penalties.length) this.results.append(text('h3', 'Fouls and warnings'), list);
    this.show('results');
  }
}

export interface LogEntry {
  at: number;
  who: string;
  alliance: Alliance;
  text: string;
  tag?: string;
}

const TAGS = { note: 'Note', warning: 'Warning', minor: 'Minor foul', major: 'Major foul' } as const;
export function foulEntry(p: Penalty): LogEntry {
  return { at: p.at, who: p.who, alliance: p.alliance, text: p.text, tag: `${TAGS[p.size]}${p.yellowCard ? ' and yellow card' : ''}, ${p.rule}` };
}

function logLine({ at, who, alliance, text: what, tag }: LogEntry): HTMLElement {
  const li = el('li');
  const minutes = `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
  li.append(text('small', minutes), text('b', who, alliance), document.createTextNode(` ${what}`));
  if (tag) li.append(text('small', tag));
  return li;
}
