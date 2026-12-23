import { CLOSE, compareRuns, type Moved } from '../auto/realTest';
import type { ExportSettings } from '../export/settings';
import { button, el, text } from './dom';
import { number } from './form';

export interface ComparePanelEvents {
  settings(): ExportSettings;
  /** Puts a corrected number in the export settings. */
  correct(key: keyof ExportSettings, value: number): void;
}

/** Where the real robot ended, next to where the simulated one did. */
export class ComparePanel {
  readonly node = el('details', 'compare');
  private readonly expected = text('p', '');
  private readonly answer = el('div', 'form');
  private readonly real: Moved = { ahead: 0, left: 0, turned: 0 };
  private readonly fields;
  private simulated: Moved | null = null;

  constructor(private readonly events: ComparePanelEvents) {
    const field = (key: keyof Moved, label: string, unit: string, most: number) =>
      number(label, unit, 0, { min: -most, max: most, step: key === 'turned' ? 1 : 0.25 }, (v) => { this.real[key] = v; this.answer.replaceChildren(); });
    this.fields = { ahead: field('ahead', 'Ahead of the start', 'in', 150), left: field('left', 'To the left of the start', 'in', 150), turned: field('turned', 'Turned counterclockwise', '°', 360) };
    this.answer.setAttribute('role', 'status');
    this.node.append(
      text('summary', 'Compare with your real robot'),
      text('p', 'Mark the middle of the robot on the floor before and after a real run. Then measure from the first mark, along the way it faced at the start. Use minus for behind, right and clockwise.', 'hint'),
      this.expected, this.fields.ahead.node, this.fields.left.node, this.fields.turned.node,
      button('Compare', () => this.compare()), this.answer,
    );
  }

  /** Where the simulated robot ended, or null before it has run. */
  setSimulated(moved: Moved | null): void {
    this.simulated = moved;
    this.answer.replaceChildren();
    this.expected.textContent = moved
      ? `The simulated robot ended ${inches(moved.ahead)} ahead, ${inches(moved.left)} left, turned ${Math.round(moved.turned)}°.`
      : 'Play this auto to the end first.';
  }

  private compare(): void {
    if (!this.simulated) {
      this.answer.replaceChildren(text('p', 'Play this auto to the end first, so there is something to compare with.'));
      return;
    }
    const { off, offTurn, passed, advice, fix } = compareRuns(this.simulated, this.real, this.events.settings());
    this.answer.replaceChildren(
      text('p', passed ? 'Close enough' : 'Not close enough', `big ${passed ? 'good' : 'bad'}`),
      text('p', `${off.toFixed(1)} inches and ${Math.round(offTurn)}° from the simulated spot. The goal is ${CLOSE} inches.`),
      ...advice.map((a) => text('p', a)),
    );
    if (!fix) return;
    const { key, label, from, to } = fix;
    this.answer.append(text('p', `${label}: ${from} should be about ${to}.`), button(`Use ${to}`, () => {
      this.events.correct(key, to);
      this.answer.replaceChildren(text('p', `${label} is ${to} now. Save the Java files again and repeat this test.`));
    }));
  }
}

const inches = (v: number) => `${v.toFixed(1).replace(/^-0\.0$/, '0.0')} in`;
