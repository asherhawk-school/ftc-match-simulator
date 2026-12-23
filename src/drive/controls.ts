import type { MechanismInput, PlaceKind } from '../robot/mechanisms';
import type { DriveCommand } from './mecanum';

/** Stick movement smaller than this is ignored, since sticks rarely rest at exactly zero. */
const DEAD_ZONE = 0.08;

export interface DriverInput extends DriveCommand, MechanismInput {
  slow: boolean;
}
export const NO_INPUT: DriverInput = { forward: 0, strafe: 0, turn: 0, slow: false, intake: false, launch: false };

/** Things that happen once per press. `person` is 0 for the first driver and 1 for the second. */
export interface DriverActions {
  reset(): void;
  switchMode(person: number): void;
  place(kind: PlaceKind, person: number): void;
  enterNectar(person: number): void;
}

/** The parts of a browser gamepad that are used, so tests can make one. */
export interface PadLike {
  id: string;
  connected: boolean;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean }[];
}

// The standard browser layout, which matches the usual FTC controllers.
const PAD = { strafe: 0, forward: 1, turn: 2, slowLeft: 4, slowRight: 5, intake: 6, launch: 7 } as const;
type Press = (actions: DriverActions, controls: Controls, person: number) => void;
const PAD_PRESSES: readonly [number, Press][] = [
  [0, (a, _, p) => a.place('pollen', p)], // A
  [1, (a, _, p) => a.place('nectar', p)], // B
  [2, (_, c, p) => c.toggleIntake(p)], // X
  [3, (a, _, p) => a.enterNectar(p)], // Y
  [8, (a, _, p) => a.switchMode(p)], // Back
  [9, (a) => a.reset()], // Start
];
const KEY_PRESSES: Record<string, Press> = {
  KeyR: (a) => a.reset(),
  KeyF: (a, _, p) => a.switchMode(p),
  KeyI: (_, c, p) => c.toggleIntake(p),
  KeyO: (a, _, p) => a.place('pollen', p),
  KeyP: (a, _, p) => a.place('nectar', p),
  KeyN: (a, _, p) => a.enterNectar(p),
};
const LAUNCH_KEY = 'Space';

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Removes the dead zone without a jump at its edge. */
export function stick(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) <= DEAD_ZONE) return 0;
  return clamp((value - Math.sign(value) * DEAD_ZONE) / (1 - DEAD_ZONE));
}

export function readPad(pad: PadLike): DriverInput {
  const pressed = (button: number) => Boolean(pad.buttons[button]?.pressed);
  return {
    // Pushing a stick up reads as negative.
    forward: 0 - stick(pad.axes[PAD.forward]),
    strafe: stick(pad.axes[PAD.strafe]),
    turn: stick(pad.axes[PAD.turn]),
    slow: pressed(PAD.slowLeft) || pressed(PAD.slowRight),
    intake: pressed(PAD.intake),
    launch: pressed(PAD.launch),
  };
}

const KEYS: Record<string, readonly [keyof DriveCommand, number]> = {
  KeyW: ['forward', 1], KeyS: ['forward', -1],
  KeyD: ['strafe', 1], KeyA: ['strafe', -1],
  KeyE: ['turn', 1], KeyQ: ['turn', -1],
  ArrowUp: ['forward', 1], ArrowDown: ['forward', -1],
  ArrowRight: ['turn', 1], ArrowLeft: ['turn', -1],
};

export function readKeys(held: ReadonlySet<string>): DriverInput {
  const input = { ...NO_INPUT, slow: held.has('ShiftLeft') || held.has('ShiftRight'), launch: held.has(LAUNCH_KEY) };
  for (const code of held) {
    const key = KEYS[code];
    if (key) input[key[0]] = clamp(input[key[0]] + key[1]);
  }
  return input;
}

/** Listens to the keyboard and to every connected gamepad. */
export class Controls {
  private readonly held = new Set<string>();
  private readonly pressedBefore = new Map<number, readonly boolean[]>();
  /** For each person, switched on until it is switched off. */
  private readonly intakes = [false, false];
  /** Two people drive two robots. See `personOf`. */
  twoPeople = false;
  /** Name of a connected gamepad, or null. */
  padName: string | null = null;
  /** The browser does not know this gamepad's layout, so its sticks may be mixed up. */
  padIsUnusual = false;

  constructor(
    private readonly actions: DriverActions,
    private readonly target: Window = window,
    private readonly pads: () => readonly (PadLike | null)[] = () => navigator.getGamepads?.() ?? [],
  ) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.release);
  }

  get intakeOn(): boolean {
    return this.intakes[0]!;
  }

  toggleIntake(person = 0): void {
    this.intakes[person] = !this.intakes[person];
  }

  /**
   * With two people and one controller, the first person has the controller and
   * the second the keyboard. With two controllers, each person has one and the
   * keyboard belongs to the first.
   */
  private get keyboardPerson(): number {
    return this.twoPeople && this.connected === 1 ? 1 : 0;
  }

  /** How many controllers are connected. */
  connected = 0;

  /** Call once per frame. */
  read(): DriverInput {
    return this.readAll()[0]!;
  }

  /** One entry per person. Call once per frame, instead of `read`. */
  readAll(): readonly DriverInput[] {
    const inputs: [DriverInput, DriverInput] = [{ ...NO_INPUT }, { ...NO_INPUT }];
    this.padName = null;
    this.padIsUnusual = false;
    const pads = this.pads();
    this.connected = pads.filter((pad) => pad?.connected).length;
    inputs[this.keyboardPerson] = readKeys(this.held);
    let order = 0;
    pads.forEach((pad, index) => {
      if (!pad?.connected) return;
      this.padName = pad.id;
      this.padIsUnusual = pad.mapping !== 'standard';
      const person = this.twoPeople ? Math.min(order, 1) : 0;
      order += 1;
      const input = inputs[person]!;
      const more = readPad(pad);
      input.forward = clamp(input.forward + more.forward);
      input.strafe = clamp(input.strafe + more.strafe);
      input.turn = clamp(input.turn + more.turn);
      input.slow ||= more.slow;
      input.launch ||= more.launch;
      input.intake ||= more.intake;
      const now = PAD_PRESSES.map(([button]) => Boolean(pad.buttons[button]?.pressed));
      const before = this.pressedBefore.get(index) ?? now;
      PAD_PRESSES.forEach(([, act], i) => { if (now[i] && !before[i]) act(this.actions, this, person); });
      this.pressedBefore.set(index, now);
    });
    inputs.forEach((input, person) => { input.intake ||= this.intakes[person]!; });
    return this.twoPeople ? inputs : [inputs[0]];
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.release);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // Leave browser shortcuts and typing alone.
    if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
    // Space presses a button that was reached with the Tab key.
    if (event.code === LAUNCH_KEY && tagOf(event.target) === 'BUTTON') return;
    if (event.code in KEYS || event.code === LAUNCH_KEY) event.preventDefault(); // Keeps panels from scrolling.
    if (!event.repeat) KEY_PRESSES[event.code]?.(this.actions, this, this.keyboardPerson);
    this.held.add(event.code);
  };
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
    // Browsers skip the key-up of other keys while Command is held.
    if (event.key === 'Meta') this.held.clear();
  };
  private readonly release = (): void => this.held.clear();
}

function isTyping(target: EventTarget | null): boolean {
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(tagOf(target) ?? '');
}

function tagOf(target: EventTarget | null): string | undefined {
  return (target as { tagName?: string } | null)?.tagName;
}
