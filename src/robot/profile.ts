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
  /** `measure` is needed to trust the simulator. `setting` is a preference, not a measurement. */
  kind: 'measure' | 'size' | 'guess' | 'setting';
}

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
];

export interface RobotProfile {
  /** Only the numbers someone has entered. */
  entered: Readonly<Partial<RobotValues>>;
  /** Every number, with placeholders where nothing has been entered. */
  values: Readonly<RobotValues>;
}

export function profileFrom(entered: Partial<RobotValues>): RobotProfile {
  const start = Object.fromEntries(ROBOT_FIELDS.map((f) => [f.key, f.placeholder])) as unknown as RobotValues;
  // Placeholder speeds keep their usual proportions next to a measured one,
  // so entering one real speed does not leave an impossible mix.
  const scale = entered.topSpeed ? entered.topSpeed / start.topSpeed
    : entered.strafeSpeed ? Math.max(1, entered.strafeSpeed / start.strafeSpeed) : 1;
  const scaled = (key: RobotKey) => {
    const { min, max } = fieldInfo(key);
    return Math.max(min, Math.min(max, Math.round(start[key] * scale)));
  };
  const values = { ...start, topSpeed: scaled('topSpeed'), strafeSpeed: scaled('strafeSpeed'), turnSpeed: scaled('turnSpeed'), ...entered };
  if (entered.topSpeed === undefined) values.topSpeed = Math.max(values.topSpeed, values.strafeSpeed);
  if (entered.strafeSpeed === undefined) values.strafeSpeed = Math.min(values.topSpeed, values.strafeSpeed);
  return { entered, values };
}

export function placeholderProfile(): RobotProfile {
  return profileFrom({});
}

export function withValue(profile: RobotProfile, key: RobotKey, value: number): RobotProfile {
  return profileFrom({ ...profile.entered, [key]: value });
}

export function withPlaceholder(profile: RobotProfile, key: RobotKey): RobotProfile {
  const { [key]: _, ...rest } = profile.entered;
  return profileFrom(rest);
}

export function fieldInfo(key: RobotKey): FieldInfo {
  return ROBOT_FIELDS.find((f) => f.key === key)!;
}

/** Driving numbers that are still placeholders. */
export function stillPlaceholders(profile: RobotProfile): FieldInfo[] {
  return ROBOT_FIELDS.filter((f) => f.kind === 'measure' && profile.entered[f.key] === undefined);
}

/** Why a number cannot be used, or null if it can. */
export function problemWith(key: RobotKey, value: number, { entered }: Pick<RobotProfile, 'entered'>): string | null {
  const { min, max, unit } = fieldInfo(key);
  if (!Number.isFinite(value)) return 'Enter a number.';
  if (value < min || value > max) return `Enter a number from ${min} to ${max} ${unit}.`;
  if (key === 'strafeSpeed' && value > (entered.topSpeed ?? Infinity)) return `Sideways cannot be faster than forward (${entered.topSpeed} in/s).`;
  if (key === 'topSpeed' && value < (entered.strafeSpeed ?? 0)) return `Forward cannot be slower than sideways (${entered.strafeSpeed} in/s).`;
  return null;
}

/** Settings that break a robot rule. */
export function ruleWarnings(values: RobotValues, season: Season): string[] {
  const [width, length, height] = season.robot.startSize;
  const over = ([['width', width], ['length', length], ['height', height]] as const).filter(([k, limit]) => values[k] > limit);
  return over.map(([k, limit]) => `${k[0]!.toUpperCase()}${k.slice(1)} is over the ${limit} in starting limit (${season.robot.startSizeRule}).`);
}

export function saveProfile(profile: RobotProfile): string {
  return JSON.stringify({ version: 1, entered: profile.entered });
}

/** Reads a saved profile. Anything missing or not usable goes back to its placeholder. */
export function loadProfile(text: string | null): RobotProfile {
  let profile = placeholderProfile();
  let saved: unknown;
  try {
    saved = (JSON.parse(text ?? 'null') as { entered?: unknown } | null)?.entered;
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
