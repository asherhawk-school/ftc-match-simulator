import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { wheelPowers, type DriveCommand, type Wheels } from '../drive/mecanum';
import { AT_REST, FULL_BATTERY, STEP, stepDrive, type Battery, type DriveConstants, type DriveStep, type Motion } from '../drive/model';
import type { RobotPose, Season } from '../season/types';

// Rapier works in meters and kilograms. Everything outside this file is in inches and pounds.
const METERS = 0.0254;
const KILOGRAMS = 0.45359237;
/** Walls are thicker than they look so nothing can be pushed through them. */
const WALL_DEPTH = 12;
/** Guess. How much the robot's sides drag along what it hits. */
const SIDE_FRICTION = 0.25;

export interface RobotBody {
  length: number;
  width: number;
  height: number;
  /** Pounds. */
  weight: number;
}

let ready: Promise<void> | null = null;
/** Rapier has to load once before a world can be made. */
export function loadPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

/** One robot on the field. It slides on the floor and bumps into everything solid. */
export class DriveWorld {
  battery: Battery = FULL_BATTERY;
  last: DriveStep = { motion: AT_REST, battery: FULL_BATTERY, slipping: [false, false, false, false], wheelSpeeds: [0, 0, 0, 0] };
  powers: Wheels = [0, 0, 0, 0];
  private readonly world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  private readonly robot: RAPIER.RigidBody;
  private collider: RAPIER.Collider | null = null;

  /** `field` is the built 3D field, so the robot hits exactly what is drawn. */
  constructor(season: Season, field: THREE.Object3D, private constants: DriveConstants, body: RobotBody, start: RobotPose) {
    this.world.timestep = STEP;
    this.addWalls(season);
    field.updateMatrixWorld(true);
    field.traverse((node) => {
      if (node instanceof THREE.Mesh && node.userData.solid) this.addSolid(node);
    });
    this.robot = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .enabledTranslations(true, true, false)
        .enabledRotations(false, false, true)
        .setCanSleep(false)
        .setCcdEnabled(true),
    );
    this.setBody(body);
    this.setPose(start);
  }

  get pose(): RobotPose {
    const { x, y } = this.robot.translation();
    return { x: x / METERS, y: y / METERS, headingDegrees: THREE.MathUtils.radToDeg(this.heading) };
  }

  /** Radians, counterclockwise from +x. */
  get heading(): number {
    const { z, w } = this.robot.rotation();
    return 2 * Math.atan2(z, w);
  }

  /** Speeds as the robot sees them, in inches and radians per second. */
  get motion(): Motion {
    const v = this.robot.linvel();
    const cos = Math.cos(this.heading);
    const sin = Math.sin(this.heading);
    return {
      forward: (v.x * cos + v.y * sin) / METERS,
      strafe: (v.x * sin - v.y * cos) / METERS,
      turn: -this.robot.angvel().z,
    };
  }

  setConstants(constants: DriveConstants): void {
    this.constants = constants;
  }

  setBody({ length, width, height, weight }: RobotBody): void {
    if (this.collider) this.world.removeCollider(this.collider, false);
    const mass = weight * KILOGRAMS;
    const [l, w, h] = [length * METERS, width * METERS, height * METERS];
    const lift = 0.1 * METERS;
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(l / 2, w / 2, (h - lift) / 2)
        .setTranslation(0, 0, (h + lift) / 2)
        .setFriction(SIDE_FRICTION)
        .setRestitution(0.1)
        .setMassProperties(mass, { x: 0, y: 0, z: 0 }, {
          x: (mass * (w * w + h * h)) / 12, y: (mass * (l * l + h * h)) / 12, z: (mass * (l * l + w * w)) / 12,
        }, { x: 0, y: 0, z: 0, w: 1 }),
      this.robot,
    );
  }

  /** Puts the robot down at rest. */
  setPose({ x, y, headingDegrees }: RobotPose): void {
    const half = THREE.MathUtils.degToRad(headingDegrees) / 2;
    this.robot.setTranslation({ x: x * METERS, y: y * METERS, z: 0 }, true);
    this.robot.setRotation({ x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) }, true);
    this.robot.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.robot.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  rechargeBattery(): void {
    this.battery = FULL_BATTERY;
  }

  /** Moves time forward by one step of STEP seconds. */
  step(command: DriveCommand): void {
    this.powers = wheelPowers(command);
    this.last = stepDrive(this.constants, this.motion, this.battery, this.powers);
    this.battery = this.last.battery;
    const { forward, strafe, turn } = this.last.motion;
    const cos = Math.cos(this.heading);
    const sin = Math.sin(this.heading);
    this.robot.setLinvel({ x: (forward * cos + strafe * sin) * METERS, y: (forward * sin - strafe * cos) * METERS, z: 0 }, true);
    this.robot.setAngvel({ x: 0, y: 0, z: -turn }, true);
    this.world.step(); // Rapier moves the robot and stops it at anything solid.
  }

  dispose(): void {
    this.world.free();
  }

  private addWalls({ field }: Season): void {
    const far = field.insideHalf + WALL_DEPTH / 2;
    const reach = field.insideHalf + WALL_DEPTH;
    for (const s of [-1, 1]) {
      this.addBox([WALL_DEPTH / 2, reach, field.wallTop / 2], [s * far, 0, field.wallTop / 2]);
      this.addBox([reach, WALL_DEPTH / 2, field.wallTop / 2], [0, s * far, field.wallTop / 2]);
    }
  }

  private addBox(half: readonly number[], at: readonly number[]): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half[0]! * METERS, half[1]! * METERS, half[2]! * METERS)
        .setTranslation(at[0]! * METERS, at[1]! * METERS, at[2]! * METERS)
        .setFriction(SIDE_FRICTION),
    );
  }

  /** Wraps a part in the tightest shape without dents. Holes, like the ones in flowers, are filled in. */
  private addSolid(mesh: THREE.Mesh): void {
    const position = mesh.geometry.getAttribute('position');
    const points = new Float32Array(position.count * 3);
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).multiplyScalar(METERS).toArray(points, i * 3);
    }
    const shape = RAPIER.ColliderDesc.convexHull(points);
    if (!shape) throw new Error(`${mesh.name} has no solid shape`);
    this.world.createCollider(shape.setFriction(SIDE_FRICTION));
  }
}
