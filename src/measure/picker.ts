import * as THREE from 'three';
import type { Season } from '../season/types';
import { nearestOnScreen, type SnapCandidate } from './distance';

export interface Pick {
  point: THREE.Vector3;
  /** What the point is on, in the user's words. */
  label: string;
  snapped: 'landmark' | 'corner' | null;
}

const LANDMARK_REACH = 16;
const CORNER_REACH = 10;
/** A landmark can sit this far behind the surface under the pointer and still count as visible. */
const HIDDEN_BEHIND = 3;

/** Turns a pointer position into a point on the field. */
export class Picker {
  private readonly ray = new THREE.Raycaster();
  private readonly landmarks: { name: string; point: THREE.Vector3 }[] = [];

  constructor(private readonly field: THREE.Object3D, private readonly season: Season) {
    this.refreshLandmarks();
  }

  /** Landmarks belong to elements, so call this after an element moves. */
  refreshLandmarks(): void {
    this.landmarks.length = 0;
    this.field.updateMatrixWorld(true);
    for (const { name, element, point } of this.season.landmarks) {
      const group = this.field.getObjectByName(element);
      if (!group) throw new Error(`Landmark "${name}" needs a field element named ${element}`);
      this.landmarks.push({ name, point: group.localToWorld(new THREE.Vector3(...point)) });
    }
  }

  get landmarkPoints(): readonly { name: string; point: THREE.Vector3 }[] {
    return this.landmarks;
  }

  pick(x: number, y: number, size: { width: number; height: number }, camera: THREE.Camera, snap = true): Pick | null {
    this.ray.setFromCamera(new THREE.Vector2((x / size.width) * 2 - 1, 1 - (y / size.height) * 2), camera);
    const hits = this.ray.intersectObject(this.field, true).filter((h) => h.object instanceof THREE.Mesh && h.object.visible);
    // Clear panels do not block the pointer unless there is nothing behind them.
    const hit = hits.find((h) => !isClear(h.object as THREE.Mesh)) ?? hits[0];

    if (snap) {
      const toScreen = (p: THREE.Vector3): readonly [number, number] => {
        const v = p.clone().project(camera);
        return [((v.x + 1) / 2) * size.width, ((1 - v.y) / 2) * size.height];
      };
      const depth = (p: THREE.Vector3) => p.clone().sub(this.ray.ray.origin).dot(this.ray.ray.direction);
      const limit = hit ? hit.distance + HIDDEN_BEHIND : Infinity;
      const near: SnapCandidate<{ name: string; point: THREE.Vector3 }>[] = this.landmarks
        .filter((l) => depth(l.point) > 0 && depth(l.point) <= limit)
        .map((l) => ({ value: l, screen: toScreen(l.point) }));
      const landmark = nearestOnScreen(near, [x, y], LANDMARK_REACH);
      if (landmark) return { point: landmark.point.clone(), label: landmark.name, snapped: 'landmark' };

      if (hit) {
        const mesh = hit.object as THREE.Mesh;
        const position = mesh.geometry.getAttribute('position');
        // Round parts have no real corners to snap to.
        if (position.count <= 200) {
          const corners: SnapCandidate<THREE.Vector3>[] = [];
          for (let i = 0; i < position.count; i++) {
            const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
            corners.push({ value: p, screen: toScreen(p) });
          }
          const corner = nearestOnScreen(corners, [x, y], CORNER_REACH);
          if (corner) return { point: corner, label: `${mesh.userData.elementName} corner`, snapped: 'corner' };
        }
      }
    }
    if (!hit) return null;
    return { point: hit.point.clone(), label: String(hit.object.userData.elementName ?? 'Field'), snapped: null };
  }
}

function isClear(mesh: THREE.Mesh): boolean {
  return (mesh.material as THREE.Material).transparent;
}
