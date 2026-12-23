import * as THREE from 'three';
import type { Part, Vec2 } from '../season/types';

/** Corner points whose tightest wrap is solid. Several together can have holes in them. */
export type Piece = THREE.Vector3[];

const RING_PIECES = 24;

/** The whole part as one piece without dents. Holes are filled in, which is all a robot notices. */
export function solidForRobots(part: Part, mesh: THREE.Mesh): Piece[] {
  if (part.scoring || part.only || part.shape.kind === 'sheet' || part.shape.kind === 'tag') return [];
  return [corners(mesh)];
}

/** Like the drawn part, with its holes open so balls can go through. */
export function solidForBalls(part: Part, mesh: THREE.Mesh): Piece[] {
  if (part.scoring || part.only === 'drawn' || part.shape.kind === 'tag') return [];
  const { shape } = part;
  if (shape.kind === 'sheet') {
    if (!shape.backing) return [];
    const near = shape.corners.map((c) => new THREE.Vector3(...c));
    const backing = new THREE.Vector3(...shape.backing);
    return [[...near, ...near.map((c) => c.clone().add(backing))]];
  }
  if (shape.kind === 'plate' && shape.holes?.[0]) {
    return ringPieces(shape.outline, shape.holes[0], shape.thickness).map((piece) => piece.map((p) => p.applyMatrix4(mesh.matrix)));
  }
  return [corners(mesh)];
}

function corners(mesh: THREE.Mesh): Piece {
  mesh.updateMatrix();
  const position = mesh.geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrix));
}

/** Cuts a plate with a hole into blocks around the hole. */
function ringPieces(outline: readonly Vec2[], hole: readonly Vec2[], thickness: number): Piece[] {
  const step = Math.max(1, Math.floor(hole.length / RING_PIECES));
  const inner = hole.filter((_, i) => i % step === 0);
  const center: Vec2 = [mean(inner.map((p) => p[0])), mean(inner.map((p) => p[1]))];
  const outer = inner.map((p) => rayToEdge(center, p, outline));
  return inner.map((a, i) => {
    const next = (i + 1) % inner.length;
    return [a, inner[next]!, outer[i]!, outer[next]!].flatMap(([x, y]) => [new THREE.Vector3(x, y, 0), new THREE.Vector3(x, y, thickness)]);
  });
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Where the line from `from` through `through` leaves the outline. */
function rayToEdge(from: Vec2, through: Vec2, outline: readonly Vec2[]): Vec2 {
  const dx = through[0] - from[0];
  const dy = through[1] - from[1];
  let farthest = 1;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!;
    const [ex, ey] = [bx - ax, by - ay];
    const cross = dx * ey - dy * ex;
    if (Math.abs(cross) < 1e-9) return;
    const t = ((ax - from[0]) * ey - (ay - from[1]) * ex) / cross;
    const u = ((ax - from[0]) * dy - (ay - from[1]) * dx) / cross;
    if (u >= 0 && u <= 1 && t > farthest) farthest = t;
  });
  return [from[0] + dx * farthest, from[1] + dy * farthest];
}
