import type { DriveCommand } from './mecanum';

/** Stick movement smaller than this is ignored, since sticks rarely rest at exactly zero. */
const DEAD_ZONE = 0.08;

export interface DriverInput extends DriveCommand {
  slow: boolean;
}

/** Things that happen once per press. */
export interface DriverActions {
  reset(): void;
  switchMode(): void;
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
const PAD = { strafe: 0, forward: 1, turn: 2, slowLeft: 4, slowRight: 5, back: 8, start: 9 } as const;

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Removes the dead zone without a jump at its edge. */
export function stick(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) <= DEAD_ZONE) return 0;
  return clamp((value - Math.sign(value) * DEAD_ZONE) / (1 - DEAD_ZONE));
}

export function readPad(pad: PadLike): DriverInput {
  return {
    // Pushing a stick up reads as negative.
    forward: 0 - stick(pad.axes[PAD.forward]),
    strafe: stick(pad.axes[PAD.strafe]),
    turn: stick(pad.axes[PAD.turn]),
    slow: Boolean(pad.buttons[PAD.slowLeft]?.pressed || pad.buttons[PAD.slowRight]?.pressed),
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
  const input = { forward: 0, strafe: 0, turn: 0, slow: held.has('ShiftLeft') || held.has('ShiftRight') };
  for (const code of held) {
    const key = KEYS[code];
    if (key) input[key[0]] = clamp(input[key[0]] + key[1]);
  }
  return input;
}

/** Listens to the keyboard and to every connected gamepad. */
export class Controls {
  private readonly held = new Set<string>();
  private readonly pressedBefore = new Map<number, { start: boolean; back: boolean }>();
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

  /** Call once per frame. */
  read(): DriverInput {
    const input = readKeys(this.held);
    this.padName = null;
    this.padIsUnusual = false;
    this.pads().forEach((pad, index) => {
      if (!pad?.connected) return;
      this.padName = pad.id;
      this.padIsUnusual = pad.mapping !== 'standard';
      const more = readPad(pad);
      input.forward = clamp(input.forward + more.forward);
      input.strafe = clamp(input.strafe + more.strafe);
      input.turn = clamp(input.turn + more.turn);
      input.slow ||= more.slow;
      const now = { start: Boolean(pad.buttons[PAD.start]?.pressed), back: Boolean(pad.buttons[PAD.back]?.pressed) };
      const before = this.pressedBefore.get(index) ?? now;
      if (now.start && !before.start) this.actions.reset();
      if (now.back && !before.back) this.actions.switchMode();
      this.pressedBefore.set(index, now);
    });
    return input;
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.release);
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // Leave browser shortcuts and typing alone.
    if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
    if (event.code in KEYS) event.preventDefault(); // Keeps the arrow keys from scrolling panels.
    if (!event.repeat && event.code === 'KeyR') this.actions.reset();
    if (!event.repeat && event.code === 'KeyF') this.actions.switchMode();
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
  const tag = (target as { tagName?: string } | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
