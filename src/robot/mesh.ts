import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Wheels } from '../drive/mecanum';
import { disposeGroup } from '../field/buildField';
import type { Alliance, RobotPose } from '../season/types';
import type { RobotValues } from './profile';

const ALLIANCE_COLOR: Record<Alliance, string> = { red: '#c8202b', blue: '#1d3fc4' };
const ROLLERS = 10;

export type RobotLook = Pick<RobotValues, 'length' | 'width' | 'height' | 'intakeSide' | 'intakeWidth' | 'launchHeight' | 'launchForward' | 'launchAngle'>;

/** What the moving parts are doing. */
export interface Working {
  wheels: Wheels;
  intake: boolean;
  launch: boolean;
}

/** Turns per second, for looks. */
const INTAKE_SPIN = 4;
const FLYWHEEL_SPIN = 12;

/** A mecanum robot the size of the real one, with an intake, a tray for balls and a flywheel launcher. The arrow points to its front. */
export class RobotMesh {
  readonly group = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly wheelRadius: number;
  /** Turns with a turret. */
  private readonly launcher = new THREE.Group();
  private readonly roller = new THREE.Group();
  private readonly flywheel = new THREE.Group();
  private rollerSpeed = 0;
  private flywheelSpeed = 0;

  constructor({ length, width, height, intakeSide, intakeWidth, launchHeight, launchForward, launchAngle }: RobotLook, alliance: Alliance) {
    this.group.name = 'robot';
    const color = ALLIANCE_COLOR[alliance];
    const radius = Math.min(2.05, length / 5, height / 2.4);
    const wheelWidth = Math.min(1.5, width / 6);
    this.wheelRadius = radius;
    const metal = material('#a9afb4');
    const dark = material('#26282b');
    const paint = material(color);
    const box = (size: [number, number, number], at: [number, number, number], m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
      mesh.position.set(...at);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    const rail = width / 2 - wheelWidth - 0.6;
    for (const s of [-1, 1]) {
      box([length - 0.6, 0.25, Math.min(3.4, height * 0.4)], [0, s * rail, radius + 0.6], metal);
      // Alliance sign on each side.
      box([length * 0.55, 0.2, height * 0.3], [0, s * (width / 2 - 0.1), height * 0.68], paint);
      for (const t of [-1, 1]) box([0.6, 0.6, height - radius], [t * (length / 2 - 0.3), s * rail, (height + radius) / 2], metal);
    }
    box([length - 1.2, 2 * rail, 0.25], [0, 0, radius + 0.4], dark);
    // The top is open in the middle, so the launcher shows. Balls ride in the tray behind it.
    const front = length / 2 - 3.2;
    box([length / 2 - front, 2 * rail + 0.6, 0.3], [(length / 2 + front) / 2, 0, height - 0.15], paint);
    const tray = Math.min(-2.2, -length / 2 + 6.8);
    box([tray + length / 2, 2 * rail + 0.6, 0.3], [(tray - length / 2) / 2, 0, height - 0.15], dark);
    for (const s of [-1, 1]) box([length, 0.3, 1.1], [0, s * (rail + 0.15), height + 0.25], paint);
    box([0.3, 2 * rail, 1.1], [-length / 2 + 0.15, 0, height + 0.25], paint);

    const arrow = new THREE.Mesh(
      new THREE.ShapeGeometry(new THREE.Shape([[1.3, 0], [-1.1, 2.4], [-0.5, 0], [-1.1, -2.4]].map(([x, y]) => new THREE.Vector2(x, y)))),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    );
    arrow.position.set((length / 2 + front) / 2, 0, height + 0.04);
    this.group.add(arrow);

    this.group.add(this.buildIntake(intakeSide, intakeSide < 2 ? length : width, intakeWidth, metal, dark));
    this.buildLauncher(launchAngle, metal, dark);
    this.launcher.position.set(launchForward, 0, launchHeight);
    this.group.add(this.launcher);
    if (launchHeight - 3 > height) box([2, 2, launchHeight - 3 - height], [launchForward, 0, (launchHeight - 3 + height) / 2], metal);

    // Same order as the wheel powers: front left, back left, front right, back right.
    for (const y of [1, -1]) {
      for (const x of [1, -1]) {
        const wheel = buildWheel(radius, wheelWidth, x * y);
        wheel.position.set(x * (length / 2 - radius - 0.2), y * (width / 2 - wheelWidth / 2 - 0.25), radius);
        this.wheels.push(wheel);
        this.group.add(wheel);
      }
    }
  }

  /** Flexible wheels on a shaft, held out by two arms. They pull balls in under them. */
  private buildIntake(side: number, across: number, wide: number, metal: THREE.Material, dark: THREE.Material): THREE.Group {
    const intake = new THREE.Group();
    intake.rotation.z = [0, Math.PI, Math.PI / 2, -Math.PI / 2][side]!;
    const at = across / 2 + 0.9;
    const add = (geometry: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => {
      const mesh = new THREE.Mesh(geometry, m);
      mesh.castShadow = true;
      to.add(mesh);
      return mesh;
    };
    for (const s of [-1, 1]) {
      const arm = add(new THREE.BoxGeometry(4.4, 0.25, 1), metal, intake);
      arm.position.set(at - 1.5, s * (wide / 2 + 0.15), 4.6);
      arm.rotation.y = 0.3;
    }
    const ramp = add(new THREE.BoxGeometry(3.4, wide - 0.4, 0.15), dark, intake);
    ramp.position.set(at - 3, 0, 1.5);
    ramp.rotation.y = 0.5;
    add(new THREE.CylinderGeometry(0.25, 0.25, wide, 12), metal, this.roller);
    const count = Math.max(2, Math.round(wide / 2.8));
    const flaps: THREE.BufferGeometry[] = [];
    for (let i = 0; i < count; i++) {
      const y = (i - (count - 1) / 2) * (wide / count);
      for (let k = 0; k < 6; k++) flaps.push(new THREE.BoxGeometry(1, 1, 0.22).translate(0.75, y, 0).rotateY((k * Math.PI) / 3));
      flaps.push(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12).translate(0, y, 0).toNonIndexed().deleteAttribute('uv'));
    }
    add(mergeGeometries(flaps.map((g) => { const flat = g.index ? g.toNonIndexed() : g; flat.deleteAttribute('uv'); return flat; })), material('#3f9a3d'), this.roller);
    this.roller.position.set(at, 0, 3.9);
    intake.add(this.roller);
    return intake;
  }

  /** A spinning wheel under a curved hood, between two plates. Balls leave between the wheel and the hood. */
  private buildLauncher(angle: number, metal: THREE.Material, dark: THREE.Material): void {
    const tilted = new THREE.Group();
    tilted.rotation.y = -THREE.MathUtils.degToRad(angle); // Along +x is where balls go.
    const add = (geometry: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = tilted) => {
      const mesh = new THREE.Mesh(geometry, m);
      mesh.castShadow = true;
      to.add(mesh);
      return mesh;
    };
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(5.6, 0.2, 5.4), metal).position.set(-1.2, s * 2.05, -1);
    add(new THREE.BoxGeometry(6.2, 3.9, 0.2), material('#4a5057')).position.set(-0.9, 0, 1.75);
    this.flywheel.position.set(-1.6, 0, -2.4);
    add(new THREE.CylinderGeometry(1.35, 1.35, 2.6, 28), material('#e07b1a'), this.flywheel);
    // Marks on the ends, so you can see it turn.
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(2.3, 0.1, 0.45), dark, this.flywheel).position.y = s * 2.2;
    add(new THREE.CylinderGeometry(0.3, 0.3, 4.6, 10), dark, this.flywheel);
    const motor = add(new THREE.CylinderGeometry(0.75, 0.75, 2.4, 18), dark);
    motor.position.set(-1.6, 3.3, -2.4);
    this.launcher.add(tilted);
    tilted.add(this.flywheel);
  }

  setPose({ x, y, headingDegrees }: RobotPose): void {
    this.group.position.set(x, y, 0);
    this.group.rotation.z = THREE.MathUtils.degToRad(headingDegrees);
  }

  /** Radians across the field. */
  aim(heading: number): void {
    this.launcher.rotation.z = heading - this.group.rotation.z;
  }

  /** Turns the wheels, the intake and the launcher. `wheels` are surface speeds in inches per second. */
  work({ wheels, intake, launch }: Working, seconds: number): void {
    const turn = 2 * Math.PI;
    this.wheels.forEach((wheel, i) => { wheel.rotation.y = (wheel.rotation.y + (wheels[i]! * seconds) / this.wheelRadius) % turn; });
    this.rollerSpeed += ((intake ? INTAKE_SPIN : 0) - this.rollerSpeed) * Math.min(1, seconds * 12);
    // A flywheel speeds up quickly and takes a while to run down.
    this.flywheelSpeed += ((launch ? FLYWHEEL_SPIN : 0) - this.flywheelSpeed) * Math.min(1, seconds * (launch ? 10 : 1.2));
    this.roller.rotation.y = (this.roller.rotation.y - this.rollerSpeed * turn * seconds) % turn;
    this.flywheel.rotation.y = (this.flywheel.rotation.y + this.flywheelSpeed * turn * seconds) % turn;
  }

  /** Makes the whole robot see-through. */
  fade(opacity: number): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = false;
      o.raycast = () => {};
      const m = o.material as THREE.Material;
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    disposeGroup(this.group);
  }
}

function material(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0 });
}

/** `hand` is 1 or -1. Seen from above, the rollers on top of the four wheels make an X. */
function buildWheel(radius: number, width: number, hand: number): THREE.Group {
  const group = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.66, radius * 0.66, width, 24), material('#c9ced2'));
  const rollerRadius = radius * 0.24;
  const up = new THREE.Vector3(0, 1, 0);
  const pieces = Array.from({ length: ROLLERS }, (_, i) => {
    const a = (i / ROLLERS) * 2 * Math.PI;
    const along = new THREE.Vector3(Math.cos(a), hand, -Math.sin(a)).normalize();
    const out = radius - rollerRadius;
    return new THREE.CapsuleGeometry(rollerRadius, width * 0.95, 4, 10)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, along))
      .translate(Math.sin(a) * out, 0, Math.cos(a) * out);
  });
  const rollers = new THREE.Mesh(mergeGeometries(pieces), material('#2f3235'));
  hub.castShadow = rollers.castShadow = true;
  group.add(hub, rollers);
  return group;
}
