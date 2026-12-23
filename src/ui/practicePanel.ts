import { averageCycle, KINDS, MEASURES, type PracticeKind, type Session } from '../practice/sessions';
import { STRATEGIES, type Verdict } from '../practice/strategy';
import type { Focus, Skill } from '../season';
import { button, el, text } from './dom';
import { number, select } from './form';
import { lineChart } from './lineChart';

export interface PracticePanelEvents {
  start(kind: Exclude<PracticeKind, 'match'>, itself: boolean): void;
  stop(): void;
  again(): void;
  clear(): void;
  compare(left: number, opponents: Skill | 'none'): void;
  stopComparing(): void;
}

const DRILLS = ['cycles', 'accuracy', 'last60'] as const;
/** Sessions in a graph. */
const SHOWN = 30;

/** Drills, how they went, progress over time, and strategy tests. */
export class PracticePanel {
  readonly node = el('section', 'panel mode-panel practice');
  private readonly setup = el('div', 'form');
  private readonly live = el('div', 'form');
  private readonly results = el('div', 'form');
  private readonly title = text('h2', '');
  private readonly counts = text('p', '', 'big');
  private readonly hint = text('p', '', 'hint');
  private readonly charts = el('div', 'form');
  private readonly note = text('p', '', 'hint');
  private readonly verdict = el('div', 'form');
  private readonly compareButton: HTMLButtonElement;
  private kind: PracticeKind = 'cycles';
  private readonly kindList;
  private comparing = false;
  private history: readonly Session[] = [];

  constructor(private readonly events: PracticePanelEvents) {
    this.node.setAttribute('aria-label', 'Practice');
    let itself = false;
    const watch = el('label', 'check');
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => { itself = box.checked; });
    watch.append(box, text('span', 'Only watch: my robot drives itself'));
    this.setup.append(text('h2', 'Practice'));
    for (const kind of DRILLS) {
      const start = button(KINDS[kind].name, () => events.start(kind, itself));
      start.className = 'primary';
      this.setup.append(start, text('p', KINDS[kind].about, 'hint'));
    }
    this.setup.append(watch, this.note);

    this.kindList = select<PracticeKind>('Show', (Object.keys(KINDS) as PracticeKind[]).map((k) => [k, KINDS[k].name] as const), this.kind, (k) => { this.kind = k; this.draw(); });
    const clear = button('Delete all results', () => { if (window.confirm('Delete every practice result? This cannot be undone.')) events.clear(); });
    this.setup.append(text('h3', 'Your progress'), this.kindList.node, this.charts, clear);

    let left = 40;
    let opponents: Skill | 'none' = 'none';
    this.compareButton = button('Compare', () => (this.comparing ? events.stopComparing() : events.compare(left, opponents)));
    this.compareButton.className = 'primary';
    this.setup.append(
      text('h3', 'What is the better plan?'),
      text('p', 'Your robot plays the end of a match by itself, 12 times for each plan. The answer is only as good as its numbers on the Robot screen.', 'hint'),
      number('Seconds left', 's', left, { min: 15, max: 60, step: 5 }, (v) => { left = v; }).node,
      select<Skill | 'none'>('Opponents', [['none', 'Nobody'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], opponents, (v) => { opponents = v; }).node,
      this.compareButton, this.verdict,
    );
    this.verdict.setAttribute('aria-live', 'polite');

    this.live.append(this.title, this.counts, this.hint, button('Stop', () => events.stop()));
    this.node.append(this.setup, this.live, this.results);
    this.show('setup');
  }

  show(what: 'setup' | 'live' | 'results'): void {
    this.setup.hidden = what !== 'setup';
    this.live.hidden = what !== 'live';
    this.results.hidden = what !== 'results';
    this.node.scrollTop = 0;
  }

  say(message: string): void {
    this.note.textContent = message;
  }

  setLive(kind: PracticeKind, counts: string): void {
    if (this.title.textContent !== KINDS[kind].name) {
      this.title.textContent = KINDS[kind].name;
      this.hint.textContent = KINDS[kind].about;
    }
    if (this.counts.textContent !== counts) this.counts.textContent = counts;
  }

  showHistory(history: readonly Session[], kind?: PracticeKind): void {
    this.history = history;
    if (kind) {
      this.kind = kind;
      this.kindList.set(kind);
    }
    this.draw();
  }

  private graphs(kind: PracticeKind): HTMLElement[] {
    const sessions = this.history.filter((s) => s.kind === kind).slice(-SHOWN);
    return MEASURES[kind].map((m) => lineChart(`${m.name}${m.less ? ' (lower is better)' : ''}`, m.unit, sessions.flatMap((s) => {
      const value = m.of(s);
      return value === null ? [] : [{ label: new Date(s.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), value }];
    })));
  }

  private draw(): void {
    this.charts.replaceChildren(...this.graphs(this.kind));
  }

  showResults(s: Session, lines: readonly string[], note: string): void {
    const facts = el('dl');
    const fact = (name: string, value: string) => facts.append(text('dt', name), text('dd', value));
    const cycle = averageCycle(s);
    fact('Points', String(s.points));
    fact('Shots that went in', s.shots ? `${s.hits} of ${s.shots} (${Math.round((100 * s.hits) / s.shots)}%)` : 'None launched');
    if (s.kind !== 'accuracy') fact('Trips', cycle === null ? 'None finished' : `${s.cycles.length}, ${cycle.toFixed(1)} s each`);
    fact('Hive tips', String(s.tips));
    const work = el('ul', 'advice');
    work.append(...lines.map((l) => text('li', l)));
    const buttons = el('div', 'row');
    buttons.append(button('Again', () => this.events.again()), button('Done', () => this.show('setup')));
    this.results.replaceChildren(
      text('h2', KINDS[s.kind].name), facts, text('h3', 'What to work on'), work,
      ...(note ? [text('p', note, 'hint')] : []), buttons,
      ...(s.cycles.length ? [text('h3', 'Your trips'), trips(s)] : []),
      text('h3', 'Your progress'), ...this.graphs(s.kind),
    );
    this.show('results');
  }

  setComparing(done: number | null, total: number): void {
    this.comparing = done !== null;
    this.compareButton.textContent = this.comparing ? `Stop (${done} of ${total})` : 'Compare';
    if (this.comparing) this.verdict.replaceChildren();
  }

  showVerdict({ averages, text: answer }: Verdict): void {
    const most = Math.max(1, ...averages.map((a) => Math.abs(a.points)));
    this.verdict.replaceChildren(text('p', answer, 'answer'), ...averages.map(({ focus, points, tips }: { focus: Focus; points: number; tips: number }) => {
      const row = el('div', 'bar-row');
      const track = el('span');
      const bar = el('i');
      bar.style.width = `${(100 * Math.max(0, points)) / most}%`;
      track.append(bar);
      row.append(text('b', STRATEGIES[focus]), track, text('span', `${points.toFixed(0)} points, ${tips.toFixed(1)} tips`, 'n'));
      return row;
    }), text('p', 'Points are what your side gained from then on, minus what the other side gained.', 'hint'));
    this.verdict.scrollIntoView({ block: 'nearest' });
  }
}

function trips({ cycles }: Session): HTMLElement {
  const table = el('table', 'results');
  const head = el('tr');
  head.append(...['Trip', 'Balls', 'Pick up', 'Aim', 'Launch', 'Back'].map((n) => text('th', n)));
  table.append(head);
  cycles.forEach((c, i) => {
    const row = el('tr');
    row.append(text('td', String(i + 1)), text('td', String(c.balls)), ...[c.collect, c.aim, c.launch, c.back].map((v) => text('td', `${v.toFixed(1)} s`)));
    table.append(row);
  });
  return table;
}
