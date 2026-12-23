import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { wheelPowers, type DriveCommand, type Wheels } from '../drive/mecanum';
import { AT_REST, FULL_BATTERY, STEP, stepDrive, type Battery, type DriveConstants, type DriveStep, type Motion } from '../drive/model';
import type { FieldElement, RobotPose, Season, Vec3 } from '../season/types';
import { Balls, PLASTIC_FRICTION, type BallSettings } from './balls';
import { solidForBalls, solidForRobots, type Piece } from './solids';
import { GROUPS, KILOGRAMS, METERS } from './units';

const GRAVITY = 9.81;
/** Walls are thicker than they look so robots cannot be pushed through them. Balls can fly over the real ones. */
const WALL_DEPTH = 12;
/** Robots faster than this get a check that they did not jump past something in one step. Inches per second. */
const FAST = 40;
/**
 * Meters. Rapier's tolerances expect things about 1 m across. Without this, balls
 * stop in mid-air next to rings they should fall through.
 */
const BALL_SIZE = 0.07;
/** How far the floor around the field reaches, and how thick floors are. */
const VENUE = 600;
const FLOOR_DEPTH = 12;
/** GUESS. Foam tiles grip balls more than plastic does. */
const FLOOR_FRICTION = 0.8;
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

/** One robot and every ball on the field. The robot slides on the floor and bumps into everything solid. */
export class DriveWorld {
  battery: Battery = FULL_BATTERY;
  last: DriveStep = { motion: AT_REST, battery: FULL_BATTERY, slipping: [false, false, false, false], wheelSpeeds: [0, 0, 0, 0] };
  powers: Wheels = [0, 0, 0, 0];
  readonly balls: Balls;
  private readonly world = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY });
  /** Elements that turn, by id. */
  private readonly moving = new Map<string, { body: RAPIER.RigidBody; axis: 'x' | 'z' }>();
  private readonly robot: RAPIER.RigidBody;
  private collider: RAPIER.Collider | null = null;
  private size = { length: 0, width: 0 };

  /** `field` is the built 3D field, so everything hits exactly what is drawn. */
  constructor(season: Season, field: THREE.Object3D, private constants: DriveConstants, body: RobotBody & BallSettings, start: RobotPose) {
    this.world.timestep = STEP;
    this.world.integrationParameters.lengthUnit = BALL_SIZE;
    this.addWalls(season);
    this.addFloor(season);
    for (const element of season.elements) if (element.solid) this.addElement(element, field);
    this.balls = new Balls(this.world, season, body, (id, position) => {
      const element = season.elements.find((e) => e.id === id)!;
      return new THREE.Vector3(...position).applyMatrix4(placement(element)).toArray();
    });
    this.robot = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .enabledTranslations(true, true, false)
        .enabledRotations(false, false, true)
        .setCanSleep(false),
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

  /** Where the robot is and how much floor it covers. */
  get footprint(): { pose: RobotPose; size: { length: number; width: number } } {
    return { pose: this.pose, size: this.size };
  }

  /** The robot's speed across the field, in inches per second. */
  get velocity(): readonly [number, number] {
    const v = this.robot.linvel();
    return [v.x / METERS, v.y / METERS];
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
    this.size = { length, width };
    const mass = weight * KILOGRAMS;
    const [l, w, h] = [length * METERS, width * METERS, height * METERS];
    const lift = 0.1 * METERS;
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(l / 2, w / 2, (h - lift) / 2)
        .setTranslation(0, 0, (h + lift) / 2)
        .setFriction(SIDE_FRICTION)
        .setRestitution(0.1)
        .setCollisionGroups(GROUPS.robot)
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
    this.robot.enableCcd(Math.hypot(forward, strafe) > FAST);
    this.balls.beforeStep(STEP);
    this.world.step(); // Rapier moves everything and stops it at anything solid.
    this.balls.afterStep();
  }

  /** Swings a moving element during the next step. Balls in it are carried along. */
  turnElement(id: string, degrees: number): void {
    const { body, axis } = this.moving.get(id)!;
    if (!body.isKinematic()) body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    body.setNextKinematicRotation(turned(axis, degrees));
  }

  /** Holds a moving element still at an angle. Balls on it can only come to rest while it is held. */
  holdElement(id: string, degrees: number): void {
    const { body, axis } = this.moving.get(id)!;
    body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    body.setRotation(turned(axis, degrees), true);
  }

  dispose(): void {
    this.world.free();
  }

  private addWalls({ field }: Season): void {
    const { insideHalf, outsideHalf, wallTop } = field;
    for (const [depth, groups] of [[WALL_DEPTH, GROUPS.forRobots], [outsideHalf - insideHalf, GROUPS.forBalls]] as const) {
      const far = insideHalf + depth / 2;
      const reach = insideHalf + depth;
      for (const s of [-1, 1]) {
        this.addBox([depth / 2, reach, wallTop / 2], [s * far, 0, wallTop / 2], groups);
        this.addBox([reach, depth / 2, wallTop / 2], [0, s * far, wallTop / 2], groups);
      }
    }
  }

  private addFloor({ field: { outsideHalf, tileThickness } }: Season): void {
    const half = FLOOR_DEPTH / 2;
    this.addBox([outsideHalf, outsideHalf, half], [0, 0, -half], GROUPS.forBalls, FLOOR_FRICTION);
    this.addBox([VENUE, VENUE, half], [0, 0, -tileThickness - half], GROUPS.forBalls, FLOOR_FRICTION);
  }

  private addBox(half: Vec3, at: Vec3, groups: number, friction = frictionFor(groups)): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half[0] * METERS, half[1] * METERS, half[2] * METERS)
        .setTranslation(at[0] * METERS, at[1] * METERS, at[2] * METERS)
        .setFriction(friction)
        .setCollisionGroups(groups),
    );
  }

  private addElement(element: FieldElement, field: THREE.Object3D): void {
    const { position, quaternion } = decompose(placement(element));
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(position.x * METERS, position.y * METERS, position.z * METERS)
        .setRotation(quaternion),
    );
    if (element.moves) this.moving.set(element.id, { body, axis: element.rotation!.axis });
    for (const part of element.parts) {
      const mesh = field.getObjectByName(`${element.id}/${part.id}`) as THREE.Mesh;
      if (element.solid === true) for (const piece of solidForRobots(part, mesh)) this.addPiece(piece, body, GROUPS.forRobots, mesh.name);
      for (const piece of solidForBalls(part, mesh)) this.addPiece(piece, body, GROUPS.forBalls, mesh.name);
    }
  }

  private addPiece(piece: Piece, body: RAPIER.RigidBody, groups: number, name: string): void {
    const shape = RAPIER.ColliderDesc.convexHull(new Float32Array(piece.flatMap((p) => [p.x * METERS, p.y * METERS, p.z * METERS])));
    if (!shape) throw new Error(`${name} has no solid shape`);
    this.world.createCollider(shape.setFriction(frictionFor(groups)).setCollisionGroups(groups), body);
  }
}

const frictionFor = (groups: number) => (groups === GROUPS.forBalls ? PLASTIC_FRICTION : SIDE_FRICTION);

/** Where an element starts, from its own space to the field's. */
function placement({ position = [0, 0, 0], rotation }: FieldElement): THREE.Matrix4 {
  const turn = rotation ? turned(rotation.axis, rotation.degrees) : new THREE.Quaternion();
  return new THREE.Matrix4().compose(new THREE.Vector3(...position), turn, new THREE.Vector3(1, 1, 1));
}

function decompose(matrix: THREE.Matrix4) {
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  matrix.decompose(position, quaternion, new THREE.Vector3());
  return { position, quaternion };
}

function turned(axis: 'x' | 'z', degrees: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(axis === 'x' ? 1 : 0, 0, axis === 'z' ? 1 : 0), THREE.MathUtils.degToRad(degrees));
}
