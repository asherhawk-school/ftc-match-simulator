/** Driver commands from -1 to 1. Right and clockwise are positive, as on a gamepad. */
export interface DriveCommand {
  forward: number;
  strafe: number;
  turn: number;
}

/** Front left, back left, front right, back right. */
export type Wheels = readonly [number, number, number, number];

export const WHEEL_NAMES = ['Front left', 'Back left', 'Front right', 'Back right'] as const;

/**
 * Standard mecanum math. It turns commands into wheel powers, and also robot
 * speeds into wheel speeds when `turn` is the speed of the wheels in a turn.
 */
export function toWheels({ forward, strafe, turn }: DriveCommand): Wheels {
  return [
    forward + strafe + turn,
    forward - strafe + turn,
    forward - strafe - turn,
    forward + strafe - turn,
  ];
}

/** Wheel powers, scaled down together when one would go past full power. */
export function wheelPowers(command: DriveCommand): Wheels {
  const wheels = toWheels(command);
  const largest = Math.max(1, ...wheels.map(Math.abs));
  return wheels.map((w) => w / largest) as unknown as Wheels;
}

/**
 * Turns a field-relative command into a robot-relative one.
 * `away` is the field direction the driver faces, and `heading` is where the
 * robot points. Both are in radians, counterclockwise from +x.
 */
export function fieldToRobot(command: DriveCommand, heading: number, away: number): DriveCommand {
  const a = heading - away;
  return {
    forward: command.forward * Math.cos(a) - command.strafe * Math.sin(a),
    strafe: command.forward * Math.sin(a) + command.strafe * Math.cos(a),
    turn: command.turn,
  };
}
