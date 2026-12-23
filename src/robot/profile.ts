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
  values: RobotValues;
  /** The values someone has entered. */
  entered: ReadonlySet<RobotKey>;
}

export function placeholderProfile(): RobotProfile {
  return {
    values: Object.fromEntries(ROBOT_FIELDS.map((f) => [f.key, f.placeholder])) as unknown as RobotValues,
    entered: new Set(),
  };
}

export function withValue(profile: RobotProfile, key: RobotKey, value: number): RobotProfile {
  return { values: { ...profile.values, [key]: value }, entered: new Set([...profile.entered, key]) };
}

export function withPlaceholder(profile: RobotProfile, key: RobotKey): RobotProfile {
  const entered = new Set(profile.entered);
  entered.delete(key);
  return { values: { ...profile.values, [key]: fieldInfo(key).placeholder }, entered };
}

export function fieldInfo(key: RobotKey): FieldInfo {
  return ROBOT_FIELDS.find((f) => f.key === key)!;
}

/** Driving numbers that are still placeholders. */
export function stillPlaceholders(profile: RobotProfile): FieldInfo[] {
  return ROBOT_FIELDS.filter((f) => f.kind === 'measure' && !profile.entered.has(f.key));
}

/** Why a number cannot be used, or null if it can. */
export function problemWith(key: RobotKey, value: number, values: RobotValues): string | null {
  const { min, max, unit } = fieldInfo(key);
  if (!Number.isFinite(value)) return 'Enter a number.';
  if (value < min || value > max) return `Enter a number from ${min} to ${max} ${unit}.`;
  if (key === 'strafeSpeed' && value > values.topSpeed) return `This cannot be faster than forward (${values.topSpeed} in/s).`;
  if (key === 'topSpeed' && value < values.strafeSpeed) return `This cannot be slower than sideways (${values.strafeSpeed} in/s).`;
  return null;
}

/** Settings that break a robot rule. */
export function ruleWarnings(values: RobotValues, season: Season): string[] {
  const [width, length, height] = season.robot.startSize;
  const over = ([['width', width], ['length', length], ['height', height]] as const).filter(([k, limit]) => values[k] > limit);
  return over.map(([k, limit]) => `${k[0]!.toUpperCase()}${k.slice(1)} is over the ${limit} in starting limit (${season.robot.startSizeRule}).`);
}

export function saveProfile(profile: RobotProfile): string {
  const values = Object.fromEntries([...profile.entered].map((k) => [k, profile.values[k]]));
  return JSON.stringify({ version: 1, entered: values });
}

/** Reads a saved profile. Anything missing or not usable goes back to its placeholder. */
export function loadProfile(text: string | null): RobotProfile {
  let profile = placeholderProfile();
  if (!text) return profile;
  let saved: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    const entered = (parsed as { entered?: unknown } | null)?.entered;
    if (!entered || typeof entered !== 'object') return profile;
    saved = entered as Record<string, unknown>;
  } catch {
    return profile;
  }
  const wanted = { ...profile.values };
  for (const { key } of ROBOT_FIELDS) if (typeof saved[key] === 'number') wanted[key] = saved[key];
  for (const { key } of ROBOT_FIELDS) {
    const value = saved[key];
    if (typeof value === 'number' && !problemWith(key, value, wanted)) profile = withValue(profile, key, value);
  }
  return profile.values.strafeSpeed > profile.values.topSpeed ? placeholderProfile() : profile;
}
