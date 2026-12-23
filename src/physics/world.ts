import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { DriveCommand, Wheels } from '../drive/mecanum';
import { STEP, type Battery, type DriveConstants, type DriveStep, type Motion } from '../drive/model';
import type { FieldElement, RobotPose, Season, Vec3 } from '../season/types';
import { Balls, PLASTIC_FRICTION, type BallSettings } from './balls';
import { Chassis, SIDE_FRICTION, type RobotBody } from './chassis';
import { solidForBalls, solidForRobots, type Piece } from './solids';
import { GROUPS, METERS } from './units';

const GRAVITY = 9.81;
/** Walls are thicker than they look so robots cannot be pushed through them. Balls can fly over the real ones. */
const WALL_DEPTH = 12;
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
const NO_DRIVE: DriveCommand = { forward: 0, strafe: 0, turn: 0 };
let ready: Promise<void> | null = null;
/** Rapier has to load once before a world can be made. */
export function loadPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

/** Every robot and ball on the field, and everything they bump into. */
export class DriveWorld {
  readonly balls: Balls;
  /** The first one is always there. Matches add more. */
  readonly robots: Chassis[] = [];
  private readonly world = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY });
  /** Elements that turn, by id. */
  private readonly moving = new Map<string, { body: RAPIER.RigidBody; axis: 'x' | 'z' }>();

  /** `field` is the built 3D field, so everything hits exactly what is drawn. */
  constructor(season: Season, field: THREE.Object3D, constants: DriveConstants, body: RobotBody & BallSettings, start: RobotPose) {
    this.world.timestep = STEP;
    this.world.integrationParameters.lengthUnit = BALL_SIZE;
    this.addWalls(season);
    this.addFloor(season);
    for (const element of season.elements) if (element.solid) this.addElement(element, field);
    this.balls = new Balls(this.world, season, body, (id, position) => {
      const element = season.elements.find((e) => e.id === id)!;
      return new THREE.Vector3(...position).applyMatrix4(placement(element)).toArray();
    });
    this.addRobot(constants, body, start);
  }

  addRobot(constants: DriveConstants, body: RobotBody, start: RobotPose): Chassis {
    const robot = new Chassis(this.world, constants, body, start);
    this.robots.push(robot);
    return robot;
  }

  removeRobot(robot: Chassis): void {
    const i = this.robots.indexOf(robot);
    if (i < 1) throw new Error('Only added robots can be removed');
    this.robots.splice(i, 1);
    robot.remove();
  }

  // The first robot, for when there is only one.
  get pose(): RobotPose { return this.robots[0]!.pose; }
  get heading(): number { return this.robots[0]!.heading; }
  get footprint() { return this.robots[0]!.footprint; }
  get velocity(): readonly [number, number] { return this.robots[0]!.velocity; }
  get motion(): Motion { return this.robots[0]!.motion; }
  get battery(): Battery { return this.robots[0]!.battery; }
  get last(): DriveStep { return this.robots[0]!.last; }
  get powers(): Wheels { return this.robots[0]!.powers; }
  setConstants(constants: DriveConstants): void { this.robots[0]!.setConstants(constants); }
  setBody(body: RobotBody): void { this.robots[0]!.setBody(body); }
  setPose(pose: RobotPose): void { this.robots[0]!.setPose(pose); }
  rechargeBattery(charge?: number): void { this.robots[0]!.rechargeBattery(charge); }

  /** Moves time forward by one step of STEP seconds. Robots without a command stand still. */
  step(...commands: readonly DriveCommand[]): void {
    this.robots.forEach((robot, i) => robot.drive(commands[i] ?? NO_DRIVE, STEP));
    this.finishStep();
  }

  /** The same, with wheel powers instead of driver commands. */
  stepPowers(powers: readonly Wheels[]): void {
    this.robots.forEach((robot, i) => robot.drivePowers(powers[i] ?? [0, 0, 0, 0], STEP));
    this.finishStep();
  }

  private finishStep(): void {
    this.balls.beforeStep(STEP);
    this.world.step(); // Rapier moves everything and stops it at anything solid.
    this.balls.afterStep();
    for (const robot of this.robots) robot.afterStep();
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
