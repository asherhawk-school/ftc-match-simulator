import type { Block, Timeline } from '../auto/plan';
import { el, text } from './dom';

const NAMES: Record<Block['kind'], string> = { drive: 'Drive', intake: 'Intake', launch: 'Launch', place: 'Place', wait: 'Wait' };

/** The 30 seconds of auto, with what happens when. */
export class TimelineBar {
  readonly node = el('div', 'timeline');
  private readonly track = el('div', 'track');
  private readonly now = el('i', 'now');

  constructor(private readonly seconds: number, private readonly pick: (point: number) => void) {
    const scale = el('div', 'scale');
    for (let t = 0; t <= seconds; t += 5) scale.append(text('small', String(t)));
    this.node.append(this.track, scale);
  }

  show({ blocks, length }: Timeline): void {
    const whole = Math.max(this.seconds, length);
    this.track.replaceChildren(...blocks.map((b) => {
      const node = el('button', b.kind);
      node.type = 'button';
      const width = ((b.end - b.start) / whole) * 100;
      node.style.left = `${(b.start / whole) * 100}%`;
      node.style.width = `${width}%`;
      node.title = `${b.label}, ${b.start.toFixed(1)} to ${b.end.toFixed(1)} s`;
      node.ariaLabel = node.title;
      if (width > 9) node.textContent = NAMES[b.kind];
      node.addEventListener('click', () => this.pick(b.point));
      return node;
    }), this.now);
    this.node.classList.toggle('too-long', length > this.seconds);
  }

  setTime(time: number): void {
    this.now.style.left = `${Math.min(100, (time / this.seconds) * 100)}%`;
  }
}
