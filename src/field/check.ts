import * as THREE from 'three';

/** Measures the finished 3D model, not the numbers that went into it. */
export class FieldProbe {
  constructor(private readonly field: THREE.Object3D) {}

  /** Every corner of the named parts, on the field. */
  points(...names: string[]): THREE.Vector3[] {
    return this.collect(names, (mesh) => mesh.matrixWorld);
  }

  /** The same, in the element's own frame. For example a hive as if it were level. */
  localPoints(...names: string[]): THREE.Vector3[] {
    return this.collect(names, (mesh) => mesh.matrix);
  }

  box(...names: string[]): THREE.Box3 {
    return new THREE.Box3().setFromPoints(this.points(...names));
  }

  size(...names: string[]): THREE.Vector3 {
    return this.box(...names).getSize(new THREE.Vector3());
  }

  localBox(...names: string[]): THREE.Box3 {
    return new THREE.Box3().setFromPoints(this.localPoints(...names));
  }

  /** Diameter of a round hole centered on the element's upright axis. */
  hole(name: string): number {
    return 2 * Math.min(...this.localPoints(name).map((p) => Math.hypot(p.x, p.y)));
  }

  count(scoring: string): number {
    return this.meshes().filter((m) => m.userData.scoring === scoring).length;
  }

  element(id: string): THREE.Object3D {
    const found = this.field.getObjectByName(id);
    if (!found) throw new Error(`No field element named ${id}`);
    return found;
  }

  meshes(): THREE.Mesh[] {
    const list: THREE.Mesh[] = [];
    this.field.traverse((node) => { if (node instanceof THREE.Mesh) list.push(node); });
    return list;
  }

  /** `element` picks every part of it. `element/part` picks one. `element/start*` picks several. */
  private collect(names: string[], matrixOf: (mesh: THREE.Mesh) => THREE.Matrix4): THREE.Vector3[] {
    this.field.updateMatrixWorld(true);
    const all = this.meshes();
    const out: THREE.Vector3[] = [];
    for (const name of names) {
      const picked = all.filter((m) => name.endsWith('*')
        ? m.name.startsWith(name.slice(0, -1))
        : m.name === name || m.userData.elementId === name);
      if (!picked.length) throw new Error(`Nothing on the field is named ${name}`);
      for (const mesh of picked) {
        const matrix = matrixOf(mesh);
        const position = mesh.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i++) {
          out.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
        }
      }
    }
    return out;
  }
}

export interface FieldCheck {
  group: string;
  name: string;
  /** Section or figure in the manual. */
  source: string;
  /** What the manual prints. Typed in again here on purpose, so a typo in the season file shows up. */
  manual: number;
  tolerance: number;
  unit: 'in' | 'deg' | 'count';
  measure: (probe: FieldProbe) => number;
  /** Set only when FIRST's own CAD disagrees with the manual and the model follows the CAD. */
  cad?: { value: number; note: string };
}

export type CheckStatus = 'match' | 'follows-cad' | 'wrong';

export interface CheckResult {
  check: FieldCheck;
  measured: number;
  status: CheckStatus;
}

export function runChecks(checks: readonly FieldCheck[], field: THREE.Object3D): CheckResult[] {
  const probe = new FieldProbe(field);
  return checks.map((check) => {
    const measured = check.measure(probe);
    const within = Math.abs(measured - check.manual) <= check.tolerance + 1e-6;
    const matchesCad = !!check.cad && Math.abs(measured - check.cad.value) <= 0.05;
    return { check, measured, status: within ? 'match' : matchesCad ? 'follows-cad' : 'wrong' };
  });
}
