import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Wheels } from '../drive/mecanum';
import { disposeGroup } from '../field/buildField';
import type { Alliance, RobotPose } from '../season/types';
import type { RobotValues } from './profile';

const ALLIANCE_COLOR: Record<Alliance, string> = { red: '#c8202b', blue: '#1d3fc4' };
const ROLLERS = 10;

export type RobotLook = Pick<RobotValues, 'length' | 'width' | 'height' | 'intakeSide' | 'intakeWidth' | 'launchHeight' | 'launchAngle'>;

/** A plain mecanum robot the size of the real one. The arrow on top points to its front. */
export class RobotMesh {
  readonly group = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly wheelRadius: number;
  /** Turns with a turret. */
  private readonly launcher = new THREE.Group();

  constructor({ length, width, height, intakeSide, intakeWidth, launchHeight, launchAngle }: RobotLook, alliance: Alliance) {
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
    box([length, 2 * rail + 0.6, 0.3], [0, 0, height - 0.15], paint);

    const size = Math.min(length, width);
    const arrow = new THREE.Mesh(
      new THREE.ShapeGeometry(new THREE.Shape([[0.34, 0], [-0.16, 0.26], [-0.04, 0], [-0.16, -0.26]].map(([x, y]) => new THREE.Vector2(x! * size, y! * size)))),
      new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    );
    arrow.position.z = height + 0.04;
    this.group.add(arrow);

    // A roller where the intake is, and a tube that points where balls are launched.
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, intakeWidth, 16), material('#3f9a3d'));
    const [sideX, sideY] = [[1, 0], [-1, 0], [0, 1], [0, -1]][intakeSide] as [number, number];
    if (sideY) roller.rotation.z = Math.PI / 2;
    roller.position.set(sideX * (length / 2 + 0.3), sideY * (width / 2 + 0.3), 3.2);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.05, 5, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#4a5057', side: THREE.DoubleSide }));
    tube.rotation.z = THREE.MathUtils.degToRad(launchAngle) - Math.PI / 2;
    this.launcher.add(tube);
    this.launcher.position.z = launchHeight;
    roller.castShadow = tube.castShadow = true;
    this.group.add(roller, this.launcher);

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

  setPose({ x, y, headingDegrees }: RobotPose): void {
    this.group.position.set(x, y, 0);
    this.group.rotation.z = THREE.MathUtils.degToRad(headingDegrees);
  }

  /** Radians across the field. */
  aim(heading: number): void {
    this.launcher.rotation.z = heading - this.group.rotation.z;
  }

  /** `speeds` are wheel surface speeds in inches per second. */
  spin(speeds: Wheels, seconds: number): void {
    this.wheels.forEach((wheel, i) => { wheel.rotation.y = (wheel.rotation.y + (speeds[i]! * seconds) / this.wheelRadius) % (2 * Math.PI); });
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
