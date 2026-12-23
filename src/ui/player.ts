import { button, el, text } from './dom';

const SPEEDS = [0.5, 1, 2, 4] as const;

export const clockText = (seconds: number): string => {
  const whole = Math.max(0, Math.ceil(seconds - 1e-6));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Play, pause, speed and a slider, for watching something that was recorded. */
export class Player {
  readonly node = el('div', 'player');
  time = 0;
  playing = false;
  private length = 1;
  private speed = 1;
  private readonly slider = el('input');
  private readonly label = text('span', '');
  private readonly play: HTMLButtonElement;
  private readonly speeds: HTMLSelectElement;

  /** `format` turns a time into text. */
  constructor(private readonly format: (time: number) => string, name = 'Time in the recording') {
    this.play = button('Play', () => {
      if (!this.playing && this.time >= this.length) this.time = 0;
      this.playing = !this.playing;
      this.draw();
    });
    this.slider.type = 'range';
    this.slider.min = '0';
    this.slider.step = '0.05';
    this.slider.ariaLabel = name;
    this.slider.addEventListener('input', () => { this.time = Number(this.slider.value); this.draw(); });
    this.speeds = el('select');
    this.speeds.ariaLabel = 'Playback speed';
    for (const s of SPEEDS) this.speeds.add(new Option(`${s}×`, String(s), s === 1, s === 1));
    this.speeds.addEventListener('change', () => { this.speed = Number(this.speeds.value); });
    this.node.append(this.play, this.slider, this.label, this.speeds);
    this.draw();
  }

  load(length: number, playing: boolean): void {
    this.length = Math.max(0.05, length);
    this.time = 0;
    this.playing = playing;
    this.slider.max = String(this.length);
    this.draw();
  }

  tick(seconds: number): void {
    if (!this.playing) return;
    this.time += seconds * this.speed;
    if (this.time >= this.length) {
      this.time = this.length;
      this.playing = false;
    }
    this.draw();
  }

  private draw(): void {
    this.play.textContent = this.playing ? 'Pause' : 'Play';
    this.slider.value = String(this.time);
    const label = this.format(this.time);
    this.label.textContent = label;
    this.slider.ariaValueText = label;
  }
}
