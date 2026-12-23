import * as THREE from 'three';
import type { Wheels } from '../drive/mecanum';
import type { Frame, Simulation } from '../drive/simulation';
import { RobotMesh, type RobotLook } from '../robot/mesh';
import type { Alliance, RobotPose } from '../season/types';

const BALL_NAMES = { pollen: 'Pollen', 'nectar-red': 'Red nectar', 'nectar-blue': 'Blue nectar' } as const;

export interface ShownRobot {
  values: RobotLook;
  alliance: Alliance;
  /** Floats above the robot. */
  tag?: string;
}

/** Draws everything that moves: robots, balls and hives. */
export class FieldView {
  private robots: { mesh: RobotMesh; tag: THREE.Sprite | null; height: number }[] = [];
  private readonly balls: readonly THREE.Object3D[];
  private readonly hives: readonly { alliance: Alliance; group: THREE.Object3D }[];
  private ghost: RobotMesh | null = null;

  /** `hivesMoved` runs when a hive turned, since points to measure from move with it. */
  constructor(private readonly scene: THREE.Scene, field: THREE.Object3D, sim: Simulation, private readonly hivesMoved: () => void) {
    // From here on balls move by themselves, so they no longer belong to the hive or flower they started in.
    this.balls = sim.world.balls.all.map((ball) => {
      const mesh = field.getObjectByName(ball.id)!;
      field.attach(mesh);
      mesh.userData.elementName = BALL_NAMES[ball.kind];
      return mesh;
    });
    this.hives = (['red', 'blue'] as const).map((alliance) => ({ alliance, group: field.getObjectByName(`hive-${alliance}`)! }));
  }

  setRobots(robots: readonly ShownRobot[]): void {
    for (const { mesh, tag } of this.robots) {
      tag?.material.map?.dispose();
      tag?.material.dispose();
      mesh.dispose();
    }
    this.robots = robots.map(({ values, alliance, tag }) => {
      const mesh = new RobotMesh(values, alliance);
      const sprite = tag ? nameTag(tag) : null;
      if (sprite) {
        sprite.position.z = values.height + 9;
        mesh.group.add(sprite);
      }
      this.scene.add(mesh.group);
      return { mesh, tag: sprite, height: values.height };
    });
  }

  /** A see-through robot that shows a plan. Null hides it. */
  setGhost(robot: ShownRobot | null): void {
    this.ghost?.dispose();
    this.ghost = robot && new RobotMesh(robot.values, robot.alliance);
    if (!this.ghost) return;
    this.ghost.fade(0.3);
    this.scene.add(this.ghost.group);
  }

  moveGhost(pose: RobotPose | null): void {
    if (!this.ghost) return;
    this.ghost.group.visible = pose !== null;
    if (pose) this.ghost.setPose(pose);
  }

  show(frame: Frame, wheelSpeeds: readonly Wheels[] | null, seconds: number): void {
    this.robots.forEach(({ mesh }, i) => {
      const robot = frame.robots[i];
      mesh.group.visible = Boolean(robot);
      if (!robot) return;
      mesh.setPose(robot.pose);
      mesh.aim(robot.aim);
      if (wheelSpeeds?.[i]) mesh.spin(wheelSpeeds[i]!, seconds);
    });
    this.balls.forEach((mesh, i) => mesh.position.set(...frame.balls[i]!));
    let turned = false;
    for (const { alliance, group } of this.hives) {
      const angle = THREE.MathUtils.degToRad(frame.hives[alliance]);
      if (group.rotation.x === angle) continue;
      group.rotation.x = angle;
      turned = true;
    }
    if (turned) this.hivesMoved();
  }
}

function nameTag(label: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const draw = canvas.getContext('2d')!;
  const font = '600 44px system-ui, sans-serif';
  draw.font = font;
  canvas.width = Math.ceil(draw.measureText(label).width) + 36;
  canvas.height = 64;
  draw.font = font;
  draw.fillStyle = '#17191c';
  draw.beginPath();
  draw.roundRect(0, 0, canvas.width, canvas.height, 14);
  draw.fill();
  draw.fillStyle = '#ffffff';
  draw.textBaseline = 'middle';
  draw.fillText(label, 18, 34);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, sizeAttenuation: true }));
  sprite.scale.set((canvas.width / canvas.height) * 5.5, 5.5, 1);
  sprite.renderOrder = 5;
  sprite.raycast = () => {}; // It is a label, not something to measure to.
  return sprite;
}
