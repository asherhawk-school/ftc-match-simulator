import * as THREE from 'three';
import { AutoDriver, startOf } from './auto/driver';
import { mirrored } from './auto/editor';
import { Library } from './auto/library';
import { CameraRig } from './camera/rig';
import type { ViewName } from './camera/views';
import { testDrive } from './drive/calibrate';
import { Controls } from './drive/controls';
import { Simulation } from './drive/simulation';
import { buildField } from './field/buildField';
import { runChecks } from './field/check';
import { inches, tileAt } from './measure/distance';
import { Picker, type Pick } from './measure/picker';
import { MeasureTool } from './measure/tool';
import type { Driver } from './match/match';
import { AutoMode } from './modes/auto';
import { DriveMode } from './modes/drive';
import { MatchMode } from './modes/match';
import type { Mode, ModeName } from './modes/mode';
import { PracticeMode } from './modes/practice';
import { loadPhysics } from './physics/world';
import { History } from './practice/sessions';
import { AimLine } from './robot/aimLine';
import { loadProfile, profileFrom, ruleWarnings, saveProfile, stillPlaceholders, withBase, withPlaceholder, withValue, type RobotProfile } from './robot/profile';
import { currentSeason, ROBOTS } from './season';
import type { Alliance, RobotPose } from './season/types';
import { Dashboard } from './ui/dashboard';
import type { AutoChoice } from './ui/matchPanel';
import { RobotPanel } from './ui/robotPanel';
import { Scoreboard } from './ui/scoreboard';
import { Shell } from './ui/shell';
import { FieldView } from './view/fieldView';
import { PathLine } from './view/pathLine';

const { season, checks } = currentSeason;
const root = document.getElementById('app')!;
const SAVED_ROBOT = 'ftc-simulator-robot';
const SAVED_AUTOS = 'ftc-simulator-autos';
const SAVED_EXPORT = 'ftc-simulator-export';
const SAVED_PRACTICE = 'ftc-simulator-practice';

async function start(): Promise<void> {
  await loadPhysics();
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e4e6e8');
  scene.fog = new THREE.Fog('#e4e6e8', 520, 1150); // Hides the edge of the venue floor.
  scene.add(new THREE.HemisphereLight('#ffffff', '#a39f96', 2.1));
  const sun = new THREE.DirectionalLight('#ffffff', 1.7);
  sun.position.set(-70, -110, 220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -140, right: 140, top: 140, bottom: -140, near: 50, far: 420 });
  sun.shadow.normalBias = 0.12;
  scene.add(sun);

  const field = buildField(season);
  scene.add(field);

  // The first visit starts with a real robot, not the made-up one.
  const savedRobot = readSaved(SAVED_ROBOT);
  let profile = savedRobot ? loadProfile(savedRobot) : profileFrom({}, ROBOTS[0]);
  const sim = new Simulation(season, field, profile);
  const aimLine = new AimLine();
  scene.add(aimLine.points);
  const controls = new Controls({
    reset: () => mode.reset(),
    switchMode: (person) => (person ? match.switchMode(person) : setFieldRelative(!sim.fieldRelative)),
    place: (kind, person) => dashboard.say(mode.place(kind, person)),
    enterNectar: (person) => dashboard.say(mode.enterNectar(person)),
  });

  const dashboard = new Dashboard({
    alliance: setAlliance,
    fieldRelative: setFieldRelative,
    reset: () => mode.reset(),
    openRobot: () => shell.toggleSide('robot', true),
    toggleIntake: () => controls.toggleIntake(),
    enterNectar: () => dashboard.say(mode.enterNectar(0)),
    driveItself: () => drive.setSelfDriving(!drive.selfDriving),
  });
  const scoreboard = new Scoreboard();
  const robotPanel = new RobotPanel({
    enter: (key, value) => setProfile(withValue(profile, key, value)),
    clear: (key) => setProfile(withPlaceholder(profile, key)),
    choose: (id) => setProfile(withBase(profile, id)),
    close: () => shell.toggleSide('robot', false),
  });

  const drive = new DriveMode(sim, {
    showRobots: () => showRobots([]),
    selfDriving: (on) => dashboard.setSelfDriving(on),
    say: (message) => dashboard.say(message),
  });
  const match = new MatchMode(sim, season, {
    showRobots,
    allianceChosen: showAlliance,
    twoPeople: (on) => { controls.twoPeople = on; },
    controllers: () => controls.connected,
    values: () => profile.values,
    auto: (choice) => autoFor(choice),
    finished: (session) => history.add(session),
  });
  const library = new Library(SAVED_AUTOS, storage());
  const pathLine = new PathLine();
  scene.add(pathLine.line);
  const auto = new AutoMode(sim, season, library, {
    showRobots,
    allianceChosen: (alliance) => {
      sim.setAlliance(alliance);
      showAlliance(alliance);
    },
    showPlan: (timeline) => {
      pathLine.show(timeline);
      view.setGhost(timeline && { values: profile.values, alliance: sim.alliance });
    },
    ghost: (pose) => view.moveGhost(pose),
    profile: () => profile,
    savedSettings: readSaved(SAVED_EXPORT),
    saveSettings: (text) => save(SAVED_EXPORT, text),
  });
  const history = new History(SAVED_PRACTICE, storage());
  const practice = new PracticeMode(sim, season, history, showRobots);
  const modes = { drive, match, auto, practice };
  let modeName: ModeName = 'drive';
  let mode: Mode = drive;

  const shell = new Shell(root, { mode: setMode, view: showView, measure: setMeasuring, layout: resize }, robotPanel.node, dashboard.node, scoreboard.node);
  shell.stage.prepend(renderer.domElement);
  shell.showChecks(runChecks(checks, field), season.rulesVersion);

  const view = new FieldView(scene, field, sim, () => {
    picker.refreshLandmarks();
    tool.moveGuides(picker.landmarkPoints);
  });
  const rig = new CameraRig(season, renderer.domElement);
  const picker = new Picker(field, season);
  const tool = new MeasureTool(shell.distance, picker.landmarkPoints);
  scene.add(tool.overlay);

  const size = { width: 1, height: 1 };
  function resize(): void {
    size.width = Math.max(1, shell.stage.clientWidth);
    size.height = Math.max(1, shell.stage.clientHeight);
    renderer.setSize(size.width, size.height, false);
    rig.resize({ ...size, covered: shell.covered, left: shell.coveredLeft });
  }
  new ResizeObserver(resize).observe(shell.stage);
  resize();

  function showRobots(tags: readonly string[]): void {
    view.setRobots(sim.robots.map((r, i) => ({ values: r.values, alliance: r.alliance, ...(tags[i] && { tag: tags[i] }) })));
  }

  function setMode(name: ModeName): void {
    if (name === modeName) return;
    mode.leave();
    modeName = name;
    mode = modes[name];
    match.view.setAutos(library.plans);
    mode.enter();
    dashboard.setAlone(name === 'drive');
    shell.setMode(name, mode.panel);
  }

  /** A saved auto for the match, turned around when it was made for the other alliance. */
  function autoFor(choice: AutoChoice): { driver: Driver; start: RobotPose } | null {
    const saved = library.plans.find((p) => choice === `path:${p.id}`);
    if (!saved) return null;
    const plan = saved.alliance === match.view.setup.alliance ? saved : mirrored(saved);
    let driver: AutoDriver | null = null;
    return { start: startOf(plan), driver: { orders: (robot, m) => (driver ??= new AutoDriver(plan, robot)).orders(robot, m) } };
  }

  /** The alliance changed, so show it everywhere. */
  function showAlliance(alliance: Alliance): void {
    dashboard.setAlliance(alliance);
    if (rig.view.startsWith('driver')) showView(`driver-${alliance}`);
  }

  function setAlliance(alliance: Alliance): void {
    sim.setAlliance(alliance);
    showAlliance(alliance);
    mode.robotChanged();
  }

  function setFieldRelative(on: boolean): void {
    sim.fieldRelative = on;
    match.setFieldRelative(on);
    practice.setFieldRelative(on);
    dashboard.setMode(on);
  }

  function showProfile(): void {
    dashboard.setPlaceholders(stillPlaceholders(profile).length);
    robotPanel.show(profile, sim.calibration, testDrive(sim.calibration.constants), [...ruleWarnings(profile.values, season), ...sim.game.problems]);
  }

  function setProfile(next: RobotProfile): void {
    profile = next;
    sim.setProfile(profile);
    mode.robotChanged();
    showProfile();
    save(SAVED_ROBOT, saveProfile(profile));
  }

  function showView(name: ViewName): void {
    rig.show(name);
    shell.setView(name);
    sun.shadow.intensity = name === 'top' ? 0 : 0.75; // Shadows look like extra parts from above.
  }

  function setMeasuring(on: boolean): void {
    tool.setActive(on);
    shell.setMeasuring(on);
    shell.showMeasurement(tool.state);
  }

  function pickAt(event: PointerEvent): Pick | null {
    const box = renderer.domElement.getBoundingClientRect();
    return picker.pick(event.clientX - box.left, event.clientY - box.top, size, rig.camera, tool.active && !event.altKey);
  }

  function describe(pick: Pick | null): string {
    if (!pick) return 'Point at the field to read a position';
    const { x, y, z } = pick.point;
    const tile = tileAt(season, x, y);
    return `x ${inches(x)}   y ${inches(y)}   z ${inches(z)} in   ${tile ? `tile ${tile}   ` : ''}${pick.label}`;
  }

  let pressed: { x: number; y: number } | null = null;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => { pressed = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) return; // The camera is being dragged.
    const pick = pickAt(e);
    shell.setStatus(describe(pick));
    if (tool.active) {
      tool.hover(pick);
      if (tool.state.open) shell.showMeasurement(tool.state);
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasClick = pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5;
    pressed = null;
    if (!wasClick || !tool.active) return;
    const pick = pickAt(e);
    if (!pick) return;
    tool.click(pick);
    shell.showMeasurement(tool.state);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !tool.active) return;
    if (tool.state.start) {
      tool.clear();
      shell.showMeasurement(tool.state);
    } else setMeasuring(false);
  });

  showView('free');
  shell.setStatus(describe(null));
  shell.setMode('drive', null);
  drive.enter();
  dashboard.setAlliance(sim.alliance);
  dashboard.setMode(sim.fieldRelative);
  showProfile();

  let last: number | null = null;
  let scoreAge = Infinity;
  renderer.setAnimationLoop((now) => {
    const seconds = last === null ? 0 : (now - last) / 1000;
    last = now;
    const inputs = controls.readAll();
    const input = inputs[0]!;
    const frame = mode.tick(seconds, inputs);
    view.show(frame, mode.live ? sim.robots.map((r) => ({ wheels: r.chassis.last.wheelSpeeds, intake: r.orders.intake, launch: r.orders.launch && r.held.length > 0 })) : null, Math.min(seconds, 0.1));
    const { you } = sim;
    const pose = frame.robots[0]!.pose;
    const shot = mode.live ? you.mechanisms.preview(pose, you.chassis.velocity) : null;
    aimLine.show(shot);
    dashboard.update({
      pose, step: you.chassis.last, powers: you.chassis.powers, slow: input.slow, intake: mode.live ? you.orders.intake : input.intake,
      held: you.held.map((b) => b.kind), capacity: profile.values.capacity,
      shotLinedUp: shot && shot.onTarget, placerLinedUp: you.mechanisms.placeTarget(pose) !== null,
      nectarLeft: sim.game.waiting(sim.alliance).length,
      padName: controls.padName, padIsUnusual: controls.padIsUnusual,
    });
    scoreAge += seconds;
    if (scoreAge > 0.1) {
      scoreboard.update(mode.status);
      scoreAge = 0;
    }
    rig.follow(pose, seconds);
    rig.update();
    tool.placeLabel(rig.camera, size);
    renderer.render(scene, rig.camera);
  });

  if (import.meta.env.DEV) Object.assign(window, { sim: { scene, field, rig, picker, tool, renderer, size, drive: sim, modes } });
}

/** Null when the browser blocks storage. */
function storage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Some browsers block storage, for example in private windows. The simulator still works without it. */
function readSaved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, text: string): void {
  try {
    localStorage.setItem(key, text);
  } catch (error) {
    console.warn('This will be lost when the page closes.', error);
  }
}

start().catch((error: unknown) => {
  console.error(error);
  const message = document.createElement('p');
  message.className = 'fatal';
  message.textContent = 'The 3D view could not start. This app needs a browser with WebGL turned on, such as a current Chrome, Edge, Firefox or Safari.';
  root.replaceChildren(message);
});
