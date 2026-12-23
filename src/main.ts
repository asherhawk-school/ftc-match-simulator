import * as THREE from 'three';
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
import { loadPhysics } from './physics/world';
import { AimLine } from './robot/aimLine';
import type { PlaceKind } from './robot/mechanisms';
import { RobotMesh } from './robot/mesh';
import { loadProfile, ruleWarnings, saveProfile, stillPlaceholders, withPlaceholder, withValue, type RobotProfile } from './robot/profile';
import { currentSeason } from './season';
import type { Alliance, RobotPose } from './season/types';
import { Dashboard } from './ui/dashboard';
import { RobotPanel } from './ui/robotPanel';
import { Scoreboard } from './ui/scoreboard';
import { Shell } from './ui/shell';

const { season, checks } = currentSeason;
const root = document.getElementById('app')!;
const SAVED_ROBOT = 'ftc-simulator-robot';
const BALL_NAMES = { pollen: 'Pollen', 'nectar-red': 'Red nectar', 'nectar-blue': 'Blue nectar' } as const;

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

  let profile = loadProfile(readSaved());
  const sim = new Simulation(season, field, profile);
  let robot = new RobotMesh(profile.values, sim.alliance);
  scene.add(robot.group);
  const aimLine = new AimLine();
  scene.add(aimLine.points);
  const controls = new Controls({
    reset: () => sim.reset(),
    switchMode: () => setFieldRelative(!sim.fieldRelative),
    place: (kind: PlaceKind) => dashboard.say(sim.place(kind)),
    enterNectar: () => dashboard.say(sim.enterNectar()),
  });

  const dashboard = new Dashboard({
    alliance: setAlliance,
    fieldRelative: setFieldRelative,
    reset: () => sim.reset(),
    openRobot: () => shell.toggleSide('robot', true),
    toggleIntake: () => controls.toggleIntake(),
    enterNectar: () => dashboard.say(sim.enterNectar()),
  });
  const scoreboard = new Scoreboard();
  const robotPanel = new RobotPanel({
    enter: (key, value) => setProfile(withValue(profile, key, value)),
    clear: (key) => setProfile(withPlaceholder(profile, key)),
    close: () => shell.toggleSide('robot', false),
  });
  const shell = new Shell(root, { view: showView, measure: setMeasuring, layout: resize }, robotPanel.node, dashboard.node, scoreboard.node);
  shell.stage.prepend(renderer.domElement);
  shell.showChecks(runChecks(checks, field), season.rulesVersion);

  // From here on balls move by themselves, so they no longer belong to the hive or flower they started in.
  const balls = sim.world.balls.all.map((ball) => {
    const mesh = field.getObjectByName(ball.id)!;
    field.attach(mesh);
    mesh.userData.elementName = BALL_NAMES[ball.kind];
    return { ball, mesh };
  });
  const hives = (['red', 'blue'] as const).map((alliance) => ({ alliance, group: field.getObjectByName(`hive-${alliance}`)! }));

  const rig = new CameraRig(season, renderer.domElement);
  const picker = new Picker(field, season);
  const tool = new MeasureTool(shell.distance, picker.landmarkPoints);
  scene.add(tool.overlay);

  const size = { width: 1, height: 1 };
  function resize(): void {
    size.width = Math.max(1, shell.stage.clientWidth);
    size.height = Math.max(1, shell.stage.clientHeight);
    renderer.setSize(size.width, size.height, false);
    rig.resize({ ...size, covered: shell.covered });
  }
  new ResizeObserver(resize).observe(shell.stage);
  resize();

  function redrawRobot(): void {
    robot.dispose();
    robot = new RobotMesh(profile.values, sim.alliance);
    scene.add(robot.group);
  }

  function setAlliance(alliance: Alliance): void {
    sim.setAlliance(alliance);
    dashboard.setAlliance(alliance);
    redrawRobot();
    if (rig.view.startsWith('driver')) showView(`driver-${alliance}`);
  }

  function setFieldRelative(on: boolean): void {
    sim.fieldRelative = on;
    dashboard.setMode(on);
  }

  function showProfile(): void {
    dashboard.setPlaceholders(stillPlaceholders(profile).length);
    robotPanel.show(profile, sim.calibration, testDrive(sim.calibration.constants), [...ruleWarnings(profile.values, season), ...sim.game.problems]);
  }

  function setProfile(next: RobotProfile): void {
    profile = next;
    sim.setProfile(profile);
    redrawRobot();
    showProfile();
    save(saveProfile(profile));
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
  dashboard.setAlliance(sim.alliance);
  dashboard.setMode(sim.fieldRelative);
  showProfile();

  function moveField(pose: RobotPose): void {
    for (const { ball, mesh } of balls) mesh.position.set(...sim.shownBall(ball, pose));
    let turned = false;
    for (const { alliance, group } of hives) {
      const angle = THREE.MathUtils.degToRad(sim.game.hives[alliance].degrees);
      if (group.rotation.x === angle) continue;
      group.rotation.x = angle;
      turned = true;
    }
    if (!turned) return;
    picker.refreshLandmarks();
    tool.moveGuides(picker.landmarkPoints);
  }

  let last: number | null = null;
  let scoreAge = Infinity;
  renderer.setAnimationLoop((now) => {
    const seconds = last === null ? 0 : (now - last) / 1000;
    last = now;
    const input = controls.read();
    sim.advance(seconds, input);
    const pose = sim.shownPose;
    robot.setPose(pose);
    robot.spin(sim.world.last.wheelSpeeds, Math.min(seconds, 0.1));
    robot.aim(sim.mechanisms.launchHeading(pose));
    moveField(pose);
    const shot = sim.mechanisms.preview(pose, sim.world.velocity);
    aimLine.show(shot);
    dashboard.update({
      pose, step: sim.world.last, powers: sim.world.powers, slow: input.slow, intake: input.intake,
      held: sim.mechanisms.held.map((b) => b.kind), capacity: profile.values.capacity,
      shotLinedUp: shot && shot.onTarget, placerLinedUp: sim.mechanisms.placeTarget(pose) !== null,
      nectarLeft: sim.game.waiting(sim.alliance).length,
      padName: controls.padName, padIsUnusual: controls.padIsUnusual,
    });
    scoreAge += seconds;
    if (scoreAge > 0.1) {
      scoreboard.update(sim.game.score(sim.robots));
      scoreAge = 0;
    }
    rig.follow(pose, seconds);
    rig.update();
    tool.placeLabel(rig.camera, size);
    renderer.render(scene, rig.camera);
  });

  if (import.meta.env.DEV) Object.assign(window, { sim: { scene, field, rig, picker, tool, renderer, size, drive: sim } });
}

/** Some browsers block storage, for example in private windows. The simulator still works without it. */
function readSaved(): string | null {
  try {
    return localStorage.getItem(SAVED_ROBOT);
  } catch {
    return null;
  }
}

function save(text: string): void {
  try {
    localStorage.setItem(SAVED_ROBOT, text);
  } catch (error) {
    console.warn('These robot numbers will be lost when the page closes.', error);
  }
}

start().catch((error: unknown) => {
  console.error(error);
  const message = document.createElement('p');
  message.className = 'fatal';
  message.textContent = 'The 3D view could not start. This app needs a browser with WebGL turned on, such as a current Chrome, Edge, Firefox or Safari.';
  root.replaceChildren(message);
});
