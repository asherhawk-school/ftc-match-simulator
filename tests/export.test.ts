import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AutoDriver } from '../src/auto/driver';
import { mirrored } from '../src/auto/editor';
import { limitsOf, toSteps, type AutoPlan, type PathPoint } from '../src/auto/plan';
import { compareRuns, movedFrom, TEST_PATHS } from '../src/auto/realTest';
import { randomErrors, runTrial, startAuto, USUAL_ERRORS } from '../src/auto/trials';
import { calibrate } from '../src/drive/calibrate';
import { exportJava } from '../src/export';
import { plain, quote } from '../src/export/javaText';
import { readSettings, settingProblems, START_SETTINGS, type ExportSettings } from '../src/export/settings';
import { zip } from '../src/export/zip';
import type { Match } from '../src/match/match';
import { loadPhysics } from '../src/physics/world';
import { placeholderProfile, profileFrom, type RobotProfile } from '../src/robot/profile';
import { biobuzz } from '../src/season/biobuzz';
import { exampleAuto, intakeAndShootAuto } from '../src/season/biobuzz.autos';
import { newSimulation } from './support/world';
// @ts-expect-error A plain script, also used from the command line.
import { fetchSdk, sdkJars } from '../scripts/get-ftc-sdk.mjs';

const run = promisify(execFile);
const p = (x: number, y: number, headingDegrees: number, more: Partial<PathPoint> = {}): PathPoint => ({ x, y, headingDegrees, before: null, after: null, power: 100, actions: [], ...more });
const tip: AutoPlan = { id: 'a', alliance: 'red', ...exampleAuto('red') };
const shoot: AutoPlan = { id: 'b', alliance: 'red', ...intakeAndShootAuto('red') };
/** Everything an auto can hold, with a name that tries to break out of the Java. */
const everything: AutoPlan = {
  id: 'c', alliance: 'blue', name: '"); } */ \\u000a Ünsafe "auto" 💥 //',
  points: [
    p(61, 0, 180, { actions: [{ kind: 'intake', on: true }, { kind: 'wait', seconds: 0.3 }] }),
    p(50, 5.5, 200, { actions: [{ kind: 'intake', on: false }], before: [3, 1.25], after: [-3, 2] }),
    p(45, 20, 90, { actions: [{ kind: 'intake', on: true }], power: 55 }),
    p(40, 25, 0, { actions: [{ kind: 'place', ball: 'nectar', count: 1 }, { kind: 'launch', count: 2 }, { kind: 'intake', on: false }] }),
    p(40, 25, 90),
  ],
};
const profile = placeholderProfile();
const files = (plan: AutoPlan, robot: RobotProfile = profile, settings: Partial<ExportSettings> = {}) => exportJava(plan, robot, calibrate(robot.values), { ...START_SETTINGS, ...settings });
const text = (list: ReturnType<typeof files>, name: string) => list.find((f) => f.name.startsWith(name))!.text;

function androidJar(): string | null {
  const platforms = join(process.env.ANDROID_HOME ?? join(homedir(), 'Library/Android/sdk'), 'platforms');
  if (!existsSync(platforms)) return null;
  const jars = readdirSync(platforms).filter((n) => n.startsWith('android-')).sort((a, b) => parseFloat(a.slice(8)) - parseFloat(b.slice(8))).map((n) => join(platforms, n, 'android.jar')).filter(existsSync);
  return jars.at(-1) ?? null;
}

let sdk: string[] | null = null;
let java = false;
let folder = '';
beforeAll(async () => {
  await loadPhysics();
  folder = mkdtempSync(join(tmpdir(), 'ftc-export-'));
  java = await run('javac', ['-version']).then(() => true, () => false);
  sdk = sdkJars() ?? await fetchSdk().catch(() => null);
}, 60_000);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

async function compile(name: string, sources: Record<string, string>, extra: string[], classpath: string[], options: string[]): Promise<string> {
  const from = join(folder, name, 'src');
  const to = join(folder, name, 'classes');
  mkdirSync(from, { recursive: true });
  mkdirSync(to, { recursive: true });
  const paths = Object.entries(sources).map(([file, content]) => {
    writeFileSync(join(from, file), content);
    return join(from, file);
  });
  await run('javac', ['-d', to, '-encoding', 'UTF-8', ...options, ...(classpath.length ? ['-cp', classpath.join(':')] : []), ...paths, ...extra], { maxBuffer: 1e7 }).catch((e: { stderr?: string }) => {
    throw new Error(`Java did not compile:\n${e.stderr}`);
  });
  return to;
}

describe('the exported code compiles against FIRST\'s SDK 12.0.0', () => {
  test.concurrent.each<[string, AutoPlan, Partial<ExportSettings>]>([
    ['the usual settings', shoot, {}],
    ['a Pinpoint and empty mechanisms', tip, { position: 'pinpoint', mechanisms: 'empty', atZero: 'coast', pods: 'swingarm', reverseForwardPod: true }],
    ['every action and awkward names', everything, { frontLeft: 'left "front" \\u0022 */', logo: 'left', usb: 'up', testPower: 100 }],
    ['a plan that only starts', { ...tip, points: tip.points.slice(0, 1) }, {}],
  ])('%s', async (name, plan, settings) => {
    const android = androidJar();
    if (!java || !sdk || !android) {
      console.warn('Not compiled: this needs javac, an Android SDK platform and the FTC SDK (npm run sdk).');
      return expect.fail('Java, Android or the FTC SDK is missing, so the exported code was not checked.');
    }
    const sources = Object.fromEntries(files(plan, profile, settings).map((f) => [f.name, f.text]));
    // Java 8, like Android Studio uses for TeamCode.
    await compile(name.replace(/\W/g, ''), sources, [], sdk, ['-source', '8', '-target', '8', '-bootclasspath', android, '-Xlint:-options', '-proc:none']);
  }, 300_000);
});

describe('the exported auto asks for the same motor powers as the simulator', () => {
  const recorded = (plan: AutoPlan, robot: RobotProfile, seed: number) => {
    const sim = newSimulation();
    sim.setProfile(robot);
    const errors = randomErrors(seed, USUAL_ERRORS);
    const { match } = startAuto(sim, biobuzz, plan, errors, seed, false);
    const driver = new AutoDriver(plan, sim.you, errors);
    const inputs: string[] = [];
    const wanted: number[][] = [];
    const ends: number[] = [];
    const actions = toSteps(plan, limitsOf(robot.values, sim.you.calibration)).flatMap((s, i) => (s.kind === 'act' && (s.action.kind === 'launch' || s.action.kind === 'place') ? [i] : []));
    let step = 0;
    (match.drivers as unknown as { 0: { orders: AutoDriver['orders'] } })[0] = {
      orders: (r, m: Match) => {
        const { volts } = r.chassis.battery;
        const orders = driver.orders(r, m);
        while (ends.length < actions.length && driver.index > actions[ends.length]!) ends.push(step);
        step += 1;
        if (!driver.finished) {
          const { x, y, heading } = driver.measured;
          inputs.push([x, y, (heading * Math.PI) / 180, volts].join(' '));
          wanted.push([...orders.powers!, orders.intake ? 1 : 0]);
        }
        return orders;
      },
    };
    while (match.time < 29.9 && !driver.finished) match.step();
    while (ends.length < actions.length) ends.push(1e9);
    return { inputs: [ends.join(' ') || '0', ...inputs], wanted };
  };

  test.concurrent.each<[string, AutoPlan, RobotProfile, number]>([
    ['tip and park', tip, profile, 3],
    ['intake and shoot, for blue', mirrored(shoot), profile, 8],
    ['every action, with another robot', everything, profileFrom({ topSpeed: 71, strafeSpeed: 52, turnSpeed: 310, timeToFull: 0.5, stopDistance: 20, startPower: 9 }), 5],
  ])('%s', async (name, plan, robot, seed) => {
    if (!java) return expect.fail('Java is missing, so the motor powers were not compared.');
    const { inputs, wanted } = recorded(plan, robot, seed);
    const list = files(plan, robot, { testPower: 100 });
    const auto = list[0]!;
    // Only the numbers from the exported hardware class. The rest of it needs a real robot.
    const limits = text(list, 'RobotHardware').match(/public static PathFollower\.Limits limits\(\) \{[^}]*\}/)![0];
    const here = join(process.cwd(), 'tests', 'java');
    const stand = readdirSync(here, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.java')).map((f) => join(here, f));
    const classes = await compile(`run${name.replace(/\W/g, '')}`, {
      [auto.name]: auto.text, 'PathFollower.java': text(list, 'PathFollower'),
      'ExportedLimits.java': `package org.firstinspires.ftc.teamcode;\n\npublic class ExportedLimits {\n    ${limits}\n}\n`,
    }, stand, [], []);
    const input = join(folder, `${name.replace(/\W/g, '')}.txt`);
    writeFileSync(input, inputs.join('\n'));
    const { stdout } = await run('java', ['-cp', classes, 'org.firstinspires.ftc.teamcode.Replay', auto.name.replace('.java', ''), input], { maxBuffer: 5e7 });
    const got = stdout.trim().split('\n').map((l) => l.split(' ').map(Number));
    expect(wanted.length).toBeGreaterThan(300);
    expect(got.length).toBe(wanted.length);
    let worst = 0;
    got.forEach((row, i) => row.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - wanted[i]![k]!)); }));
    expect(worst).toBeLessThan(1e-9);
  }, 300_000);
});

describe('what the files say', () => {
  test('safety: low power first, a time limit, and everything stops with the OpMode', () => {
    const auto = text(files(shoot), 'BioBuzzAuto_');
    expect(files(shoot)[0]!.name).toBe('BioBuzzAuto_IntakeAndShoot.java');
    expect(auto).toContain('TEST_POWER = 0.3;');
    expect(auto).toContain('TIME_LIMIT = 30;');
    expect(auto).toMatch(/finally \{\s+robot\.stop\(\);/);
    expect(auto).toContain('opModeIsActive() && matchClock.seconds() < TIME_LIMIT');
  });
  test('it names your hardware and says what was never measured', () => {
    const own = text(files(tip, profile, { frontLeft: 'lf', intake: 'roller' }), 'RobotHardware');
    expect(own).toContain('{"lf", "backLeft", "frontRight", "backRight"}');
    expect(own).toContain('INTAKE = "roller"');
    expect(own).toContain('NOT MEASURED YET: top speed forward,');
    const measured = profileFrom({ topSpeed: 60, strafeSpeed: 50, turnSpeed: 200, timeToFull: 0.6, stopDistance: 12, weight: 30 });
    expect(text(files(tip, measured), 'RobotHardware')).not.toContain('NOT MEASURED');
  });
  test('no AprilTags, because those on the hives move', () => {
    for (const f of files(shoot)) expect(f.text).not.toMatch(/import.*(vision|AprilTag)/);
  });
  test('typed text cannot become code', () => {
    expect(quote('a"b\\c\n💥')).toBe('"a\\"b\\\\c\\u000a\\ud83d\\udca5"');
    expect(plain('x */ \\u000a // y')).toBe('x u000a y');
  });
  test('settings are checked and survive damage', () => {
    expect(settingProblems(START_SETTINGS)).toEqual([]);
    expect(settingProblems({ ...START_SETTINGS, backLeft: 'frontLeft' }).join()).toMatch(/same name/);
    expect(settingProblems({ ...START_SETTINGS, imu: ' ' }).join()).toMatch(/needs a name/);
    expect(settingProblems({ ...START_SETTINGS, logo: 'up', usb: 'down' }).join()).toMatch(/cannot face/);
    expect(readSettings('{nonsense')).toEqual(START_SETTINGS);
    expect(readSettings(JSON.stringify({ frontLeft: 'lf', testPower: 900, logo: 'sideways', reverseIntake: true }))).toEqual({ ...START_SETTINGS, frontLeft: 'lf', reverseIntake: true });
  });
  test('the zip opens', async () => {
    const list = files(tip);
    const data = zip(list);
    const path = join(folder, 'java.zip');
    writeFileSync(path, data);
    const { stdout } = await run('unzip', ['-t', path]);
    expect(stdout).toContain('No errors detected');
    const { stdout: back } = await run('unzip', ['-p', path, 'PathFollower.java'], { maxBuffer: 1e7 });
    expect(back).toBe(readFileSync('src/export/java/PathFollower.java', 'utf8'));
  });
});

describe('testing the real robot', () => {
  test('every test path ends where it should, without touching anything', () => {
    const sim = newSimulation();
    const ends = TEST_PATHS.map((t) => {
      const plan: AutoPlan = { ...t, id: t.name };
      return movedFrom(t.points[0]!, runTrial(sim, biobuzz, plan, 1, null).end);
    });
    const want = [[24, 0, 0], [0, 0, 90], [0, -24, 0], [20, 24, 90]];
    ends.forEach(({ ahead, left, turned }, i) => {
      expect(Math.hypot(ahead - want[i]![0]!, left - want[i]![1]!)).toBeLessThan(1);
      expect(Math.abs(turned - want[i]![2]!)).toBeLessThan(2.5);
    });
  });
  const none = { ahead: 0, left: 0, turned: 0 };
  test('passes within 3 inches', () => {
    expect(compareRuns({ ...none, ahead: 24 }, { ...none, ahead: 22, left: 1 }, START_SETTINGS)).toMatchObject({ passed: true });
    expect(compareRuns({ ...none, ahead: 24 }, { ...none, ahead: 20.9 }, START_SETTINGS)).toMatchObject({ passed: false });
    expect(compareRuns({ ...none, turned: 90 }, { ...none, turned: 80 }, START_SETTINGS)).toMatchObject({ passed: false, advice: [expect.stringMatching(/logo/)] });
  });
  test('works out the number to correct', () => {
    expect(compareRuns({ ...none, ahead: 24 }, { ...none, ahead: 21 }, START_SETTINGS).fix).toMatchObject({ key: 'wheelDiameter', to: 3.579 });
    expect(compareRuns({ ...none, left: -24 }, { ...none, left: -20 }, START_SETTINGS).fix).toMatchObject({ key: 'strafeShare', to: 0.75 });
    expect(compareRuns({ ...none, left: -24 }, { ...none, left: -20 }, { ...START_SETTINGS, position: 'pinpoint' })).toMatchObject({ fix: null, advice: [expect.stringMatching(/pod/)] });
    expect(compareRuns({ ...none, ahead: 24 }, { ...none, ahead: -23 }, START_SETTINGS)).toMatchObject({ fix: null, advice: [expect.stringMatching(/opposite/)] });
  });
});
