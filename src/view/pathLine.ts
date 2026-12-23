import * as THREE from 'three';
import type { Timeline } from '../auto/plan';

const MOST = 60 * 41;

/** The planned path on the 3D field's floor. */
export class PathLine {
  readonly line: THREE.Line;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST * 3), 3));
    this.line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: '#d1006f' }));
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.line.raycast = () => {};
  }

  show(timeline: Timeline | null): void {
    this.line.visible = timeline !== null;
    if (!timeline) return;
    const position = this.line.geometry.getAttribute('position') as THREE.BufferAttribute;
    let n = 0;
    for (const step of timeline.steps) {
      if (step.kind !== 'drive') continue;
      for (let i = 0; i < step.drive.x.length && n < MOST; i++) position.setXYZ(n++, step.drive.x[i]!, step.drive.y[i]!, 0.35);
    }
    this.line.geometry.setDrawRange(0, n);
    position.needsUpdate = true;
  }
}
