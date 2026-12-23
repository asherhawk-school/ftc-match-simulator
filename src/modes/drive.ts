import type { DriverInput } from '../drive/controls';
import type { Frame, Simulation } from '../drive/simulation';
import type { PlaceKind } from '../robot/mechanisms';
import type { Mode, Status } from './mode';

/** Driving alone with no clock. */
export class DriveMode implements Mode {
  readonly panel = null;
  readonly live = true;

  constructor(private readonly sim: Simulation, private readonly showRobots: () => void) {}

  enter(): void {
    this.reset();
  }
  leave(): void {}
  tick(seconds: number, inputs: readonly DriverInput[]): Frame {
    this.sim.advance(seconds, inputs[0]!);
    return this.sim.frame;
  }
  get status(): Status {
    return { score: this.sim.game.score(this.sim.onField), clock: null };
  }
  reset(): void {
    this.sim.reset();
    this.showRobots();
  }
  place(kind: PlaceKind): string | null {
    return this.sim.place(kind);
  }
  enterNectar(): string | null {
    return this.sim.enterNectar();
  }
  robotChanged(): void {
    this.showRobots();
  }
}
