/** What the exported code needs to know about the real robot. Saved in the browser, next to the robot's numbers. */
export interface ExportSettings {
  frontLeft: string;
  backLeft: string;
  frontRight: string;
  backRight: string;
  reverseFrontLeft: boolean;
  reverseBackLeft: boolean;
  reverseFrontRight: boolean;
  reverseBackRight: boolean;
  atZero: 'brake' | 'coast';
  position: 'encoders' | 'pinpoint';
  wheelDiameter: number;
  ticksPerTurn: number;
  strafeShare: number;
  imu: string;
  logo: Direction;
  usb: Direction;
  pinpoint: string;
  pods: 'swingarm' | 'fourBar';
  forwardPodLeft: number;
  strafePodForward: number;
  reverseForwardPod: boolean;
  reverseStrafePod: boolean;
  mechanisms: 'working' | 'empty';
  intake: string;
  reverseIntake: boolean;
  launcher: string;
  reverseLauncher: boolean;
  feeder: string;
  flywheelDiameter: number;
  flywheelTicks: number;
  feederRest: number;
  feederPush: number;
  /** Percent of the planned power for the exported auto. */
  testPower: number;
}
export type Direction = 'up' | 'down' | 'left' | 'right' | 'forward' | 'backward';
export type SettingKey = keyof ExportSettings;

const DIRECTIONS: readonly (readonly [Direction, string])[] = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['forward', 'Forward'], ['backward', 'Backward']];

export type SettingInfo =
  | { key: SettingKey; label: string; kind: 'name'; start: string }
  | { key: SettingKey; label: string; kind: 'check'; start: boolean }
  | { key: SettingKey; label: string; kind: 'choice'; start: string; options: readonly (readonly [string, string])[] }
  | { key: SettingKey; label: string; kind: 'number'; start: number; unit: string; min: number; max: number; step: number };

export interface SettingGroup {
  title: string;
  about: string;
  settings: readonly SettingInfo[];
  /** Only shown when it matters. */
  when?: (s: ExportSettings) => boolean;
}

const name = (key: SettingKey, label: string, start: string): SettingInfo => ({ key, label, kind: 'name', start });
const check = (key: SettingKey, label: string, start = false): SettingInfo => ({ key, label, kind: 'check', start });
const number = (key: SettingKey, label: string, start: number, unit: string, min: number, max: number, step: number): SettingInfo => ({ key, label, kind: 'number', start, unit, min, max, step });

/** Every start value is a common one, not a measurement of your robot. */
export const SETTING_GROUPS: readonly SettingGroup[] = [
  {
    title: 'Drive motors', about: 'The names have to match the robot configuration on the Driver Hub. The Wheel check OpMode shows which motors to reverse.',
    settings: [
      name('frontLeft', 'Front left', 'frontLeft'), check('reverseFrontLeft', 'Reversed', true),
      name('backLeft', 'Back left', 'backLeft'), check('reverseBackLeft', 'Reversed', true),
      name('frontRight', 'Front right', 'frontRight'), check('reverseFrontRight', 'Reversed'),
      name('backRight', 'Back right', 'backRight'), check('reverseBackRight', 'Reversed'),
      { key: 'atZero', label: 'At zero power', kind: 'choice', start: 'brake', options: [['brake', 'Brake'], ['coast', 'Coast']] },
    ],
  },
  {
    title: 'Knowing where it is', about: '',
    settings: [
      { key: 'position', label: 'Uses', kind: 'choice', start: 'encoders', options: [['encoders', 'Drive wheel encoders and the hub'], ['pinpoint', 'goBILDA Pinpoint and two pods']] },
    ],
  },
  {
    title: 'Encoders and hub', about: '312 RPM goBILDA motors count 537.7 per turn. Drive sideways a measured distance to find the last number.', when: (s) => s.position === 'encoders',
    settings: [
      number('wheelDiameter', 'Wheel diameter', 4.09, 'in', 1, 12, 0.01), number('ticksPerTurn', 'Encoder counts per wheel turn', 537.7, '', 1, 20000, 0.1),
      number('strafeShare', 'Sideways distance per wheel distance', 0.9, '', 0.3, 1.5, 0.01),
      name('imu', 'Name of the IMU', 'imu'),
      { key: 'logo', label: 'Hub logo faces', kind: 'choice', start: 'up', options: DIRECTIONS },
      { key: 'usb', label: 'Hub USB ports face', kind: 'choice', start: 'forward', options: DIRECTIONS },
    ],
  },
  {
    title: 'Pinpoint', about: 'Measured from the middle of the robot. Use minus for right and back.', when: (s) => s.position === 'pinpoint',
    settings: [
      name('pinpoint', 'Name of the Pinpoint', 'pinpoint'),
      { key: 'pods', label: 'Pods', kind: 'choice', start: 'fourBar', options: [['fourBar', 'goBILDA 4-Bar'], ['swingarm', 'goBILDA Swingarm']] },
      number('forwardPodLeft', 'Forward pod, left of the middle', 0, 'in', -12, 12, 0.05), check('reverseForwardPod', 'Reversed'),
      number('strafePodForward', 'Sideways pod, ahead of the middle', 0, 'in', -12, 12, 0.05), check('reverseStrafePod', 'Reversed'),
    ],
  },
  {
    title: 'Intake and launcher', about: 'The working code is for one intake motor, one flywheel motor and one servo that pushes balls into the flywheel.',
    settings: [
      { key: 'mechanisms', label: 'Code', kind: 'choice', start: 'working', options: [['working', 'Working intake and launcher'], ['empty', 'Empty methods, I will write them']] },
    ],
  },
  {
    title: 'Intake and launcher parts', about: 'A bare goBILDA Yellow Jacket motor counts 28 per turn.', when: (s) => s.mechanisms === 'working',
    settings: [
      name('intake', 'Intake motor', 'intake'), check('reverseIntake', 'Reversed'),
      name('launcher', 'Flywheel motor', 'launcher'), check('reverseLauncher', 'Reversed'),
      number('flywheelDiameter', 'Flywheel diameter', 4, 'in', 1, 8, 0.01), number('flywheelTicks', 'Encoder counts per flywheel turn', 28, '', 1, 5000, 0.1),
      name('feeder', 'Feeder servo', 'feeder'), number('feederRest', 'Servo at rest', 0, '', 0, 1, 0.01), number('feederPush', 'Servo pushing', 0.3, '', 0, 1, 0.01),
    ],
  },
  {
    title: 'First runs', about: 'Start slow, with someone ready to press stop. This makes the whole auto slower, so it may not finish in 30 seconds.',
    settings: [number('testPower', 'Share of the planned power', 30, '%', 10, 100, 5)],
  },
];

const ALL = SETTING_GROUPS.flatMap((g) => g.settings);

export const START_SETTINGS = Object.fromEntries(ALL.map((s) => [s.key, s.start])) as unknown as ExportSettings;

/** What is wrong with these settings, for someone to fix before exporting. */
export function settingProblems(s: ExportSettings): string[] {
  const list: string[] = [];
  const shown = SETTING_GROUPS.filter((g) => !g.when || g.when(s)).flatMap((g) => g.settings);
  const names = shown.flatMap((i) => (i.kind === 'name' ? [{ label: i.label, value: String(s[i.key]).trim() }] : []));
  for (const { label, value } of names) if (!value) list.push(`${label} needs a name.`);
  for (const [i, a] of names.entries()) {
    const same = names.slice(0, i).find((b) => a.value && b.value === a.value);
    if (same) list.push(`${same.label} and ${a.label.toLowerCase()} have the same name, "${a.value}".`);
  }
  const opposite: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left', forward: 'backward', backward: 'forward' };
  if (s.position === 'encoders' && (s.logo === s.usb || opposite[s.logo] === s.usb)) list.push('The hub logo and USB ports cannot face the same or opposite ways.');
  return list;
}

/** One setting changed from outside the form, held inside its limits. */
export function withSetting(settings: ExportSettings, key: SettingKey, value: number): ExportSettings {
  const info = ALL.find((s) => s.key === key)!;
  return info.kind === 'number' ? { ...settings, [key]: Math.max(info.min, Math.min(info.max, value)) } : settings;
}

/** Reads saved settings. Anything missing or not usable goes back to its start value. */
export function readSettings(text: string | null): ExportSettings {
  const settings: Record<string, unknown> = { ...START_SETTINGS };
  let saved: unknown = null;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch { /* Damaged, so start over. */ }
  if (saved && typeof saved === 'object') {
    for (const info of ALL) {
      const value = (saved as Record<string, unknown>)[info.key];
      const good = info.kind === 'name' ? typeof value === 'string' && value.length <= 60
        : info.kind === 'check' ? typeof value === 'boolean'
          : info.kind === 'choice' ? info.options.some(([o]) => o === value)
            : typeof value === 'number' && value >= info.min && value <= info.max;
      if (good) settings[info.key] = value;
    }
  }
  return settings as unknown as ExportSettings;
}
