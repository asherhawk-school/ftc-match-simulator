import type { DriverInput } from '../drive/controls';
import type { Frame, Simulation } from '../drive/simulation';
import type { Situation } from '../match/match';
import type { PlaceKind } from '../robot/mechanisms';
import { ComputerDriver } from '../season';
import type { Mode, Status } from './mode';

export interface DriveModeEvents {
  showRobots(): void;
  /** It started or stopped driving itself. */
  selfDriving(on: boolean): void;
  say(message: string): void;
}

/** Longer than anyone will watch. There is no clock here. */
const NO_END = 1e6;
/** Seconds between nectar the robot has earned, like a drive team would bring it. */
const NECTAR_PACE = 2;
/** How far a stick has to move before you take over. */
const TAKE_OVER = 0.25;

/** Driving alone with no clock, or watching the robot pick up and launch by itself. */
export class DriveMode implements Mode {
  readonly panel = null;
  readonly live = true;
  private robot: ComputerDriver | null = null;
  private time = 0;
  private nectarWait = 0;

  constructor(private readonly sim: Simulation, private readonly events: DriveModeEvents) {}

  get selfDriving(): boolean {
    return this.robot !== null;
  }

  setSelfDriving(on: boolean): void {
    if (on === this.selfDriving) return;
    this.robot = on ? new ComputerDriver('hard', 1 + Math.floor(Math.random() * 1000)) : null;
    this.time = 0;
    this.nectarWait = NECTAR_PACE;
    this.events.selfDriving(on);
  }

  enter(): void {
    this.reset();
  }
  leave(): void {
    this.setSelfDriving(false);
  }

  tick(seconds: number, inputs: readonly DriverInput[]): Frame {
    const input = inputs[0]!;
    if (this.robot && Math.max(Math.abs(input.forward), Math.abs(input.strafe), Math.abs(input.turn)) > TAKE_OVER) {
      this.setSelfDriving(false);
      this.events.say('You are driving again.');
    }
    if (this.robot) this.sim.run(seconds, () => this.stepItself(this.robot!));
    else this.sim.advance(seconds, input);
    return this.sim.frame;
  }

  private stepItself(robot: ComputerDriver): void {
    const { sim } = this;
    const { time } = this;
    const situation: Situation = { clock: { phase: 'teleop', time, phaseLeft: NO_END, left: NO_END }, sim, drivers: [robot], fouls: { pinning: () => 0 } };
    sim.step([robot.orders(sim.you, situation)]);
    this.time += sim.stepSeconds;
    this.nectarWait -= sim.stepSeconds;
    if (this.nectarWait > 0) return;
    this.nectarWait = NECTAR_PACE;
    if (sim.game.allowedNectar(sim.alliance, NO_END) > 0) sim.enterNectar();
    if (robot.canScore === false) {
      this.setSelfDriving(false);
      this.events.say('This launcher cannot reach the raised cell from anywhere. Change its speed or angle under Robot.');
    }
  }

  get status(): Status {
    return { score: this.sim.game.score(this.sim.onField), clock: null };
  }
  reset(): void {
    const on = this.selfDriving;
    this.setSelfDriving(false);
    this.sim.reset();
    this.events.showRobots();
    this.setSelfDriving(on);
  }
  place(kind: PlaceKind): string | null {
    return this.sim.place(kind);
  }
  enterNectar(): string | null {
    return this.sim.enterNectar();
  }
  robotChanged(): void {
    this.setSelfDriving(false);
    this.events.showRobots();
  }
}
