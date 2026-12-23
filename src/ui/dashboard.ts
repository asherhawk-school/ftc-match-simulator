import type { DriveStep } from '../drive/model';
import { WHEEL_NAMES, type Wheels } from '../drive/mecanum';
import type { Alliance, BallKind, RobotPose } from '../season/types';
import { button, choice, el, text } from './dom';

export interface DashboardEvents {
  alliance(alliance: Alliance): void;
  fieldRelative(on: boolean): void;
  reset(): void;
  openRobot(): void;
  toggleIntake(): void;
  enterNectar(): void;
  driveItself(): void;
}

export interface Readout {
  pose: RobotPose;
  step: DriveStep;
  powers: Wheels;
  slow: boolean;
  held: readonly BallKind[];
  capacity: number;
  intake: boolean;
  /** Whether the next shot would go in, or null with nothing to launch. */
  shotLinedUp: boolean | null;
  placerLinedUp: boolean;
  /** Nectar the drive team still has. */
  nectarLeft: number;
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
  private readonly shot = text('dd', '');
  private readonly placer = text('dd', '');
  private readonly held = el('div', 'held');
  private readonly message = text('p', '', 'message');
  private readonly intake: HTMLButtonElement;
  private readonly nectar: HTMLButtonElement;
  private shownHeld = '';
  private clearMessage = 0;
  private readonly wheels: { row: HTMLElement; bar: HTMLElement; value: HTMLElement }[] = [];
  private readonly help = text('p', '', 'help');
  private readonly mode;
  private readonly alliance;
  private readonly notice: HTMLButtonElement;
  private readonly setupRow: HTMLElement;
  private readonly itself: HTMLButtonElement;

  constructor(events: DashboardEvents) {
    this.node.setAttribute('aria-label', 'Driving');
    this.notice = button('', () => events.openRobot());
    this.notice.className = 'notice';

    const list = el('dl');
    list.append(text('dt', 'Heading'), this.heading, text('dt', 'Position'), this.position, text('dt', 'Battery'), this.battery, text('dt', 'Next shot'), this.shot, text('dt', 'Placer'), this.placer);
    this.held.setAttribute('role', 'img');
    this.message.setAttribute('role', 'status');
    this.intake = button('Intake', () => events.toggleIntake());
    this.nectar = button('', () => events.enterNectar());
    const actions = el('div', 'row');
    actions.append(this.intake, this.nectar);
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
    this.setupRow = row;
    row.append(this.alliance.node, button('Reset', () => events.reset()));
    this.itself = button('', () => events.driveItself());
    this.itself.className = 'primary';
    this.setSelfDriving(false);
    this.node.append(this.notice, this.itself, this.speed, this.held, list, wheels, actions, this.message, this.mode.node, row, this.help);
  }

  setMode(fieldRelative: boolean): void {
    this.mode.set(fieldRelative ? 'field' : 'robot');
  }

  /** Choosing an alliance and starting over only make sense while driving alone. */
  setAlone(alone: boolean): void {
    this.setupRow.hidden = this.itself.hidden = !alone;
  }

  setSelfDriving(on: boolean): void {
    this.itself.textContent = on ? 'Stop, I will drive' : 'Watch it intake and shoot';
  }

  setAlliance(alliance: Alliance): void {
    this.alliance.set(alliance);
  }

  /** `count` is how many driving numbers have not been measured yet. */
  setPlaceholders(count: number): void {
    this.notice.hidden = count === 0;
    this.notice.textContent = `${count} driving ${count === 1 ? 'number is a placeholder' : 'numbers are placeholders'}. Enter your robot's.`;
  }

  /** Shows a short message for a few seconds. */
  say(message: string | null): void {
    if (!message) return;
    this.message.textContent = message;
    window.clearTimeout(this.clearMessage);
    this.clearMessage = window.setTimeout(() => { this.message.textContent = ''; }, 3000);
  }

  private showHeld(held: readonly BallKind[], capacity: number): void {
    const key = `${held.join()}/${capacity}`;
    if (key === this.shownHeld) return;
    this.shownHeld = key;
    this.held.replaceChildren(...Array.from({ length: Math.max(capacity, held.length) }, (_, i) => el('i', held[i] ?? 'empty')));
    const nectar = held.filter((k) => k !== 'pollen').length;
    this.held.ariaLabel = `Holding ${held.length - nectar} pollen and ${nectar} nectar. Room for ${capacity}.`;
  }

  update({ pose, step, powers, slow, held, capacity, intake, shotLinedUp, placerLinedUp, nectarLeft, padName, padIsUnusual }: Readout): void {
    this.showHeld(held, capacity);
    set(this.shot, shotLinedUp === null ? 'Nothing to launch' : shotLinedUp ? 'Lined up' : 'Would miss');
    this.shot.classList.toggle('good', shotLinedUp === true);
    set(this.placer, placerLinedUp ? 'Lined up' : 'No flower');
    this.placer.classList.toggle('good', placerLinedUp);
    set(this.intake, intake ? 'Intake on' : 'Intake off');
    this.intake.ariaPressed = String(intake);
    set(this.nectar, `Enter nectar (${nectarLeft})`);
    this.nectar.disabled = nectarLeft === 0;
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
        ? 'Left stick moves, right stick turns, bumpers slow. Left trigger or X: intake. Right trigger: launch. A places pollen, B nectar. Y enters nectar. Back: mode. Start: reset.'
        : 'W A S D move, Q E turn, Shift slows. I: intake. Space: launch. O places pollen, P nectar. N enters nectar. F: mode. R: reset. Or press a button on a controller.');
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
