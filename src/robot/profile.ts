import { BALL_WEIGHT, GUESSES, ROBOTS, type BaseRobot, type Source } from '../season';
import type { Season } from '../season/types';

/**
 * The numbers that describe one robot. Every value starts as a placeholder and
 * stays marked as one until someone enters a measurement for it.
 */
export interface RobotValues {
  topSpeed: number;
  strafeSpeed: number;
  turnSpeed: number;
  timeToFull: number;
  stopDistance: number;
  weight: number;
  length: number;
  width: number;
  height: number;
  grip: number;
  startPower: number;
  slowSpeed: number;
  intakeSide: number;
  intakeWidth: number;
  intakeReach: number;
  intakeTime: number;
  capacity: number;
  launchSpeed: number;
  launchAngle: number;
  launchHeight: number;
  launchForward: number;
  launchTime: number;
  launchSpread: number;
  turret: number;
  placer: number;
  placeHeight: number;
  placeReach: number;
  placeTolerance: number;
  placeTime: number;
  pollenWeight: number;
  nectarWeight: number;
  bounceHeight: number;
  tipSeconds: number;
}
export type RobotKey = keyof RobotValues;

export interface FieldInfo {
  key: RobotKey;
  label: string;
  unit: string;
  hint: string;
  min: number;
  max: number;
  /** PLACEHOLDER. Not measured and not from the manual. */
  placeholder: number;
  /** `measure` is needed to trust the driving. `setting` is a preference, not a measurement. */
  kind: 'measure' | 'size' | 'guess' | 'setting' | 'intake' | 'launcher' | 'placer' | 'balls';
  /** Named choices. The value is a position in this list. */
  options?: readonly string[];
  /** Only whole numbers make sense. */
  whole?: true;
}

export const INTAKE_SIDES = ['Front', 'Back', 'Left', 'Right'] as const;

export const ROBOT_FIELDS: readonly FieldInfo[] = [
  { key: 'topSpeed', label: 'Top speed forward', unit: 'in/s', min: 10, max: 150, placeholder: 55, kind: 'measure', hint: 'Get up to full speed, then time a marked distance.' },
  { key: 'strafeSpeed', label: 'Top speed sideways', unit: 'in/s', min: 5, max: 150, placeholder: 43, kind: 'measure', hint: 'The same test while strafing.' },
  { key: 'turnSpeed', label: 'Top turning speed', unit: '°/s', min: 20, max: 900, placeholder: 200, kind: 'measure', hint: 'Time 10 full spins in place, then divide 3600 by the seconds.' },
  { key: 'timeToFull', label: 'Time to full speed', unit: 's', min: 0.1, max: 5, placeholder: 0.7, kind: 'measure', hint: 'From a standstill at full power until it reaches 95% of top speed.' },
  { key: 'stopDistance', label: 'Stopping distance', unit: 'in', min: 1, max: 150, placeholder: 14, kind: 'measure', hint: 'Let go of the sticks at full speed, with the brake or coast setting you use in matches.' },
  { key: 'weight', label: 'Weight with battery', unit: 'lb', min: 3, max: 150, placeholder: 30, kind: 'measure', hint: 'Changes how hard it hits things. Your measured times already include it.' },
  { key: 'length', label: 'Length, front to back', unit: 'in', min: 6, max: 24, placeholder: 18, kind: 'size', hint: '' },
  { key: 'width', label: 'Width', unit: 'in', min: 6, max: 24, placeholder: 18, kind: 'size', hint: '' },
  { key: 'height', label: 'Height', unit: 'in', min: 3, max: 29, placeholder: 14, kind: 'size', hint: '' },
  { key: 'grip', label: 'Tire grip', unit: 'g', min: 0.2, max: 2, placeholder: 0.9, kind: 'guess', hint: 'Lower numbers make the wheels slip sooner.' },
  { key: 'startPower', label: 'Smallest power that moves it', unit: '%', min: 0, max: 30, placeholder: 5, kind: 'guess', hint: 'Raise the power slowly until the robot starts to roll.' },
  { key: 'slowSpeed', label: 'Slow mode power', unit: '%', min: 5, max: 100, placeholder: 40, kind: 'setting', hint: 'Used while you hold slow mode.' },

  { key: 'intakeSide', label: 'Side it picks up from', unit: '', min: 0, max: 3, placeholder: 0, kind: 'intake', hint: '', options: INTAKE_SIDES },
  { key: 'intakeWidth', label: 'Width of the pickup', unit: 'in', min: 2, max: 24, placeholder: 14, kind: 'intake', hint: '' },
  { key: 'intakeReach', label: 'Reach past the robot', unit: 'in', min: 1.5, max: 8, placeholder: 3, kind: 'intake', hint: 'From that side of the robot to the center of the farthest ball it can grab. A flower needs 2.4.' },
  { key: 'intakeTime', label: 'Time per ball', unit: 's', min: 0.05, max: 5, placeholder: 0.3, kind: 'intake', hint: 'Film it picking up a row of balls, then divide.' },
  { key: 'capacity', label: 'Balls it holds', unit: '', min: 1, max: 12, placeholder: 4, kind: 'intake', hint: '', whole: true },

  { key: 'launchSpeed', label: 'Launch speed', unit: 'in/s', min: 50, max: 600, placeholder: 220, kind: 'launcher', hint: 'Film a shot next to a tape measure and count frames over the first foot or two.' },
  { key: 'launchAngle', label: 'Launch angle', unit: '°', min: 10, max: 89, placeholder: 65, kind: 'launcher', hint: 'Up from level.' },
  { key: 'launchHeight', label: 'Launch height', unit: 'in', min: 3, max: 29, placeholder: 14, kind: 'launcher', hint: 'Where the ball leaves the robot.' },
  { key: 'launchForward', label: 'Launch point ahead of the middle', unit: 'in', min: -12, max: 12, placeholder: 0, kind: 'launcher', hint: 'From the middle of the robot. Behind the middle is negative.' },
  { key: 'launchTime', label: 'Time between shots', unit: 's', min: 0.05, max: 10, placeholder: 0.4, kind: 'launcher', hint: '' },
  { key: 'launchSpread', label: 'Scatter', unit: '°', min: 0, max: 20, placeholder: 1.5, kind: 'launcher', hint: 'About two thirds of shots land within this angle of where it aims. 0 never misses.' },
  { key: 'turret', label: 'Aims by itself', unit: '', min: 0, max: 1, placeholder: 0, kind: 'launcher', hint: 'A turret turns to your raised cell. Without one, point the robot.', options: ['No', 'Turret'] },

  { key: 'placer', label: 'Has a flower placer', unit: '', min: 0, max: 1, placeholder: 1, kind: 'placer', hint: '', options: ['No', 'Yes'] },
  { key: 'placeHeight', label: 'Release height', unit: 'in', min: 3, max: 40, placeholder: 23, kind: 'placer', hint: 'Bottom of the ball when it lets go.' },
  { key: 'placeReach', label: 'Reach past the front', unit: 'in', min: 0, max: 12, placeholder: 2.4, kind: 'placer', hint: 'From the front of the robot to the ball. The middle of a flower is 2.4 behind its front edge.' },
  { key: 'placeTolerance', label: 'Lines itself up within', unit: 'in', min: 0.1, max: 4, placeholder: 1.5, kind: 'placer', hint: 'How far off you can park and still get the ball in.' },
  { key: 'placeTime', label: 'Time per ball', unit: 's', min: 0.05, max: 10, placeholder: 0.5, kind: 'placer', hint: '' },

  { key: 'pollenWeight', label: 'Pollen weight', unit: 'oz', min: 0.2, max: 6, placeholder: BALL_WEIGHT.pollen, kind: 'balls', hint: 'AndyMark lists 0.055 lb. To check it, weigh 10 and divide by 10.' },
  { key: 'nectarWeight', label: 'Nectar weight', unit: 'oz', min: 0.2, max: 8, placeholder: BALL_WEIGHT.nectar, kind: 'balls', hint: 'AndyMark lists 0.091 lb. To check it, weigh as many as you have and divide.' },
  { key: 'bounceHeight', label: 'Bounce height', unit: 'in', min: 0, max: 30, placeholder: GUESSES.bounceHeight, kind: 'balls', hint: 'Drop one from 36 inches onto a field tile. Measure to the bottom of the ball.' },
  { key: 'tipSeconds', label: 'Time for a hive to tip', unit: 's', min: 0.2, max: 10, placeholder: GUESSES.tipSeconds, kind: 'balls', hint: 'Film one from when it starts to move until the damper stops it.' },
];

export interface RobotProfile {
  /** The robot that fills in the numbers nobody has entered. Null for plain placeholders. */
  base: BaseRobot | null;
  /** Only the numbers someone has entered. */
  entered: Readonly<Partial<RobotValues>>;
  /** Every number, with placeholders where nothing has been entered. */
  values: Readonly<RobotValues>;
}

export function profileFrom(entered: Partial<RobotValues>, base: BaseRobot | null = null): RobotProfile {
  const start = Object.fromEntries(ROBOT_FIELDS.map((f) => [f.key, base?.numbers[f.key]?.value ?? f.placeholder])) as unknown as RobotValues;
  // Placeholder speeds keep their usual proportions next to a measured one,
  // so entering one real speed does not leave an impossible mix.
  const scale = entered.topSpeed ? entered.topSpeed / start.topSpeed
    : entered.strafeSpeed ? Math.max(1, entered.strafeSpeed / start.strafeSpeed) : 1;
  const scaled = (key: RobotKey) => {
    const { min, max } = fieldInfo(key);
    return scale === 1 ? start[key] : Math.max(min, Math.min(max, Math.round(start[key] * scale)));
  };
  const values = { ...start, topSpeed: scaled('topSpeed'), strafeSpeed: scaled('strafeSpeed'), turnSpeed: scaled('turnSpeed'), ...entered };
  if (entered.topSpeed === undefined) values.topSpeed = Math.max(values.topSpeed, values.strafeSpeed);
  if (entered.strafeSpeed === undefined) values.strafeSpeed = Math.min(values.topSpeed, values.strafeSpeed);
  return { base, entered, values };
}

export function placeholderProfile(): RobotProfile {
  return profileFrom({});
}

/** Another robot underneath, with the numbers you entered still on top. */
export function withBase(profile: RobotProfile, id: string): RobotProfile {
  return profileFrom(profile.entered, ROBOTS.find((r) => r.id === id) ?? null);
}

/** Where a number that nobody entered came from, or null for a placeholder. */
export function sourceOf({ base, entered }: RobotProfile, key: RobotKey): Source | null {
  if (entered[key] !== undefined) return null;
  if (key === 'pollenWeight' || key === 'nectarWeight') return { tag: 'Published', from: '' };
  return base?.numbers[key] ?? null;
}

export function withValue(profile: RobotProfile, key: RobotKey, value: number): RobotProfile {
  return profileFrom({ ...profile.entered, [key]: value }, profile.base);
}

export function withPlaceholder(profile: RobotProfile, key: RobotKey): RobotProfile {
  const { [key]: _, ...rest } = profile.entered;
  return profileFrom(rest, profile.base);
}

export function fieldInfo(key: RobotKey): FieldInfo {
  return ROBOT_FIELDS.find((f) => f.key === key)!;
}

/** Driving numbers nobody has measured on your robot yet. */
export function stillPlaceholders(profile: RobotProfile): FieldInfo[] {
  return ROBOT_FIELDS.filter((f) => f.kind === 'measure' && profile.entered[f.key] === undefined);
}

/** Why a number cannot be used, or null if it can. */
export function problemWith(key: RobotKey, value: number, { entered }: Pick<RobotProfile, 'entered'>): string | null {
  const { min, max, unit, whole, options } = fieldInfo(key);
  if (!Number.isFinite(value)) return 'Enter a number.';
  if (value < min || value > max) return `Enter a number from ${min} to ${max}${unit && ` ${unit}`}.`;
  if ((whole || options) && !Number.isInteger(value)) return 'Enter a whole number.';
  if (key === 'strafeSpeed' && value > (entered.topSpeed ?? Infinity)) return `Sideways cannot be faster than forward (${entered.topSpeed} in/s).`;
  if (key === 'topSpeed' && value < (entered.strafeSpeed ?? 0)) return `Forward cannot be slower than sideways (${entered.strafeSpeed} in/s).`;
  return null;
}

/** Settings that break a robot rule. */
export function ruleWarnings(values: RobotValues, season: Season): string[] {
  const [width, length, height] = season.robot.startSize;
  const over = ([['width', width], ['length', length], ['height', height]] as const).filter(([k, limit]) => values[k] > limit);
  return [
    ...over.map(([k, limit]) => `${k[0]!.toUpperCase()}${k.slice(1)} is over the ${limit} in starting limit (${season.robot.startSizeRule}).`),
    ...season.robot.limits.filter(({ key }) => values.placer || key !== 'placeHeight').filter(({ key, min = -Infinity, max = Infinity }) => values[key] < min || values[key] > max).map((l) => l.warning),
  ];
}

export function saveProfile(profile: RobotProfile): string {
  return JSON.stringify({ version: 1, base: profile.base?.id ?? null, entered: profile.entered });
}

/** Reads a saved profile. Anything missing or not usable goes back to its placeholder. */
export function loadProfile(text: string | null): RobotProfile {
  let profile = placeholderProfile();
  let saved: unknown;
  try {
    const file = JSON.parse(text ?? 'null') as { base?: unknown; entered?: unknown } | null;
    if (typeof file?.base === 'string') profile = withBase(profile, file.base);
    saved = file?.entered;
  } catch {
    return profile;
  }
  if (!saved || typeof saved !== 'object') return profile;
  for (const { key } of ROBOT_FIELDS) {
    const value = (saved as Record<string, unknown>)[key];
    if (typeof value === 'number' && !problemWith(key, value, profile)) profile = withValue(profile, key, value);
  }
  return profile;
}
