import { NO_INPUT, type DriverInput } from '../drive/controls';
import type { Orders, SimRobot } from '../drive/robot';
import type { Driver, Match } from './match';

/** A person with a controller. Something else has to drive during auto, since people may not. */
export class PersonDriver implements Driver {
  input: DriverInput = NO_INPUT;
  fieldRelative = false;

  /** `itself` drives in driver control too, for watching your own robot play. */
  constructor(readonly auto: Driver, private readonly itself: Driver | null = null) {}

  orders(robot: SimRobot, match: Match): Orders {
    if (match.clock.phase === 'auto') return this.auto.orders(robot, match);
    if (this.itself) return this.itself.orders(robot, match);
    return match.sim.ordersFrom(this.input, robot, this.fieldRelative);
  }
}
