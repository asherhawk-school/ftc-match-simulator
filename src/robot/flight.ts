import type { Vec3 } from '../season/types';

const GRAVITY = 386.09; // Inches per second squared

/**
 * Where a ball goes if it hits nothing, one point every `step` seconds, until it
 * reaches the floor. `drag` is from `airDrag`. The physics does the same sum.
 */
export function flightPath(from: Vec3, velocity: Vec3, drag: number, step = 1 / 120): Vec3[] {
  const path: Vec3[] = [from];
  let [x, y, z] = from;
  let [vx, vy, vz] = velocity;
  while (z > 0 && path.length * step < 5) {
    const keep = 1 - drag * Math.hypot(vx, vy, vz) * step;
    vx *= keep;
    vy *= keep;
    vz = vz * keep - GRAVITY * step;
    x += vx * step;
    y += vy * step;
    z += (vz + (GRAVITY * step) / 2) * step; // Gravity acts all through the step, not at its start.
    path.push([x, y, z]);
  }
  return path;
}
