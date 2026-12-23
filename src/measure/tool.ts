import * as THREE from 'three';
import type { Vec3 } from '../season/types';
import { inches, measure, type Measurement } from './distance';
import type { Pick } from './picker';

export interface MeasureState {
  start: Pick | null;
  end: Pick | null;
  /** True while the second point still follows the pointer. */
  open: boolean;
  result: Measurement | null;
}

const COLOR = 0xe6007a;
const asVec3 = (v: THREE.Vector3): Vec3 => [v.x, v.y, v.z];

/** Click one point, click another, read the distance. A third click starts again. */
export class MeasureTool {
  readonly overlay = new THREE.Group();
  state: MeasureState = { start: null, end: null, open: false, result: null };

  private readonly line: THREE.Line;
  private readonly guides: THREE.Points;
  private readonly startDot = dot(7, COLOR);
  private readonly endDot = dot(7, COLOR);
  private readonly hoverDot = dot(9, 0x111111);

  constructor(private readonly label: HTMLElement, landmarks: readonly { point: THREE.Vector3 }[]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    this.line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: COLOR, depthTest: false, transparent: true }));
    this.line.frustumCulled = false;
    this.line.renderOrder = 10;
    this.guides = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, color: 0xffffff, depthTest: true, transparent: true, opacity: 0.95 }),
    );
    this.guides.renderOrder = 9;
    this.guides.frustumCulled = false;
    this.moveGuides(landmarks);
    this.overlay.add(this.guides, this.line, this.startDot, this.endDot, this.hoverDot);
    this.overlay.visible = false;
    this.redraw();
  }

  /** Call after landmarks move. */
  moveGuides(landmarks: readonly { point: THREE.Vector3 }[]): void {
    this.guides.geometry.setFromPoints(landmarks.map((l) => l.point));
  }

  get active(): boolean {
    return this.overlay.visible;
  }

  setActive(on: boolean): void {
    this.overlay.visible = on;
    this.clear();
  }

  clear(): void {
    this.state = { start: null, end: null, open: false, result: null };
    this.hoverDot.visible = false;
    this.redraw();
  }

  click(pick: Pick): void {
    const { start, open } = this.state;
    if (start && open) this.set(start, pick, false);
    else this.set(pick, null, true);
  }

  hover(pick: Pick | null): void {
    this.hoverDot.visible = !!pick?.snapped;
    if (pick) this.hoverDot.position.copy(pick.point);
    if (this.state.start && this.state.open) this.set(this.state.start, pick, true);
  }

  /** Keeps the distance label on the middle of the line. Call once per frame. */
  placeLabel(camera: THREE.Camera, size: { width: number; height: number }): void {
    const { start, end, result } = this.state;
    if (!this.active || !start || !end || !result) {
      this.label.hidden = true;
      return;
    }
    const middle = start.point.clone().add(end.point).multiplyScalar(0.5).project(camera);
    this.label.hidden = middle.z > 1;
    this.label.textContent = `${inches(result.straight)} in`;
    const x = THREE.MathUtils.clamp(((middle.x + 1) / 2) * size.width, 50, size.width - 50);
    const y = THREE.MathUtils.clamp(((1 - middle.y) / 2) * size.height, 24, size.height - 24);
    this.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  }

  private set(start: Pick, end: Pick | null, open: boolean): void {
    const result = end ? measure(asVec3(start.point), asVec3(end.point)) : null;
    this.state = { start, end, open, result };
    this.redraw();
  }

  private redraw(): void {
    const { start, end } = this.state;
    this.startDot.visible = !!start;
    this.endDot.visible = !!end;
    this.line.visible = !!start && !!end;
    if (start) this.startDot.position.copy(start.point);
    if (end) this.endDot.position.copy(end.point);
    if (start && end) {
      const position = this.line.geometry.getAttribute('position');
      position.setXYZ(0, start.point.x, start.point.y, start.point.z);
      position.setXYZ(1, end.point.x, end.point.y, end.point.z);
      position.needsUpdate = true;
    }
  }
}

function dot(size: number, color: number): THREE.Points {
  const points = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
    new THREE.PointsMaterial({ size, sizeAttenuation: false, color, depthTest: false, transparent: true }),
  );
  points.renderOrder = 11;
  points.frustumCulled = false;
  return points;
}
