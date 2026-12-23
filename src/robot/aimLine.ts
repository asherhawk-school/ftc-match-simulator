import * as THREE from 'three';
import type { Vec3 } from '../season/types';

const POINTS = 90;
const COLORS = { lined: 0x1b7a3d, off: 0x4a5057 };

/** Dots along the path the next ball would take. Bigger and green when it would go in. */
export class AimLine {
  readonly points: THREE.Points;
  private readonly material = new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, color: COLORS.off });

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 3), 3));
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  show(shot: { path: readonly Vec3[]; onTarget: boolean } | null): void {
    this.points.visible = shot !== null;
    if (!shot) return;
    const position = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const step = Math.max(1, Math.ceil(shot.path.length / POINTS));
    let count = 0;
    for (let i = 0; i < shot.path.length; i += step) position.setXYZ(count++, ...shot.path[i]!);
    this.points.geometry.setDrawRange(0, count);
    position.needsUpdate = true;
    this.material.color.setHex(shot.onTarget ? COLORS.lined : COLORS.off);
    this.material.size = shot.onTarget ? 6 : 4;
  }
}
