import type { DriveStep } from '../drive/model';
import { WHEEL_NAMES, type Wheels } from '../drive/mecanum';
import type { Alliance, RobotPose } from '../season/types';
import { button, choice, el, text } from './dom';

export interface DashboardEvents {
  alliance(alliance: Alliance): void;
  fieldRelative(on: boolean): void;
  reset(): void;
  openRobot(): void;
}

export interface Readout {
  pose: RobotPose;
  step: DriveStep;
  powers: Wheels;
  slow: boolean;
  padName: string | null;
  padIsUnusual: boolean;
}

/** Live numbers and driving choices, in the bottom right corner. */
export class Dashboard {
  readonly node = el('section', 'panel dashboard');
  private readonly speed = text('p', '0', 'big');
  private readonly heading = text('dd', '');
  private readonly position = text('dd', '');
  private readonly battery = text('dd', '');
  private readonly wheels: { row: HTMLElement; bar: HTMLElement; value: HTMLElement }[] = [];
  private readonly help = text('p', '', 'help');
  private readonly mode;
  private readonly alliance;
  private readonly notice: HTMLButtonElement;

  constructor(events: DashboardEvents) {
    this.node.setAttribute('aria-label', 'Driving');
    this.notice = button('', () => events.openRobot());
    this.notice.className = 'notice';

    const list = el('dl');
    list.append(text('dt', 'Heading'), this.heading, text('dt', 'Position'), this.position, text('dt', 'Battery'), this.battery);
    const wheels = el('div', 'wheels');
    // Laid out like the robot seen from above: left wheels on the left.
    for (const i of [0, 2, 1, 3]) {
      const row = el('div', 'wheel');
      const bar = el('i');
      const value = text('b', '0%');
      const track = el('span');
      track.append(bar);
      row.append(text('small', WHEEL_NAMES[i]!), value, track);
      this.wheels[i] = { row, bar, value };
      wheels.append(row);
    }
    this.mode = choice('Driving mode', [['robot', 'Robot-relative'], ['field', 'Field-relative']], (v) => events.fieldRelative(v === 'field'));
    this.alliance = choice('Alliance', [['red', 'Red'], ['blue', 'Blue']], (v) => events.alliance(v));
    const row = el('div', 'row');
    row.append(this.alliance.node, button('Reset', () => events.reset()));
    this.node.append(this.notice, this.speed, list, wheels, this.mode.node, row, this.help);
  }

  setMode(fieldRelative: boolean): void {
    this.mode.set(fieldRelative ? 'field' : 'robot');
  }

  setAlliance(alliance: Alliance): void {
    this.alliance.set(alliance);
  }

  /** `count` is how many driving numbers have not been measured yet. */
  setPlaceholders(count: number): void {
    this.notice.hidden = count === 0;
    this.notice.textContent = `${count} placeholder ${count === 1 ? 'number' : 'numbers'}. Enter your robot's.`;
  }

  update({ pose, step, powers, slow, padName, padIsUnusual }: Readout): void {
    const { forward, strafe } = step.motion;
    set(this.speed, `${Math.hypot(forward, strafe).toFixed(0)} in/s${slow ? ' slow' : ''}`);
    set(this.heading, `${(Math.round(pose.headingDegrees) % 360 + 360) % 360}°`);
    set(this.position, `x ${plain(pose.x, 1)}  y ${plain(pose.y, 1)}`);
    set(this.battery, `${step.battery.volts.toFixed(1)} V, ${Math.round(step.battery.charge * 100)}%`);
    this.wheels.forEach(({ row, bar, value }, i) => {
      const power = powers[i]!;
      const slipping = step.slipping[i]!;
      set(value, slipping ? 'Slipping' : `${plain(power * 100, 0)}%`);
      row.classList.toggle('slipping', slipping);
      bar.style.transform = `scaleX(${power.toFixed(3)})`;
    });
    set(this.help, padIsUnusual
      ? 'The browser does not know this controller\'s layout, so the sticks may be mixed up. If it has an X/D switch, try the other side.'
      : padName
        ? 'Controller: left stick moves, right stick turns, bumpers slow. Back switches mode, Start resets.'
        : 'Keys: W A S D move, Q E turn, Shift slows. F switches mode, R resets. Or press a button on a controller.');
  }
}

/** Avoids showing "-0". */
function plain(value: number, digits: number): string {
  const shown = value.toFixed(digits);
  return Number(shown) === 0 ? (0).toFixed(digits) : shown;
}

/** Skips the page update when nothing changed, since this runs every frame. */
function set(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}
