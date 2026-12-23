import * as THREE from 'three';
import { expect, test } from 'vitest';
import { chaseView, driverView, freeViewStart, topView, type CameraPose } from '../src/camera/views';
import { biobuzz } from '../src/season/biobuzz';

function onScreen(pose: CameraPose, point: [number, number, number]) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 1, 1500);
  camera.up.set(...pose.up);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  return new THREE.Vector3(...point).project(camera);
}

test('top view has red on the left and the audience at the bottom', () => {
  expect(onScreen(topView(), [-60, 0, 0]).x).toBeLessThan(0);
  expect(onScreen(topView(), [0, -60, 0]).y).toBeLessThan(0);
});

test('drivers stand inside their own alliance area and see both hives', () => {
  for (const a of ['red', 'blue'] as const) {
    const pose = driverView(biobuzz, a);
    const depth = Math.abs(pose.position[0]) - biobuzz.field.outsideHalf;
    expect(Math.sign(pose.position[0])).toBe(a === 'red' ? -1 : 1);
    expect(depth).toBeGreaterThan(0);
    expect(depth).toBeLessThan(54);
    for (const x of [-12.75, 12.75]) {
      const p = onScreen(pose, [x, 0, 44]);
      expect(Math.abs(p.x)).toBeLessThan(1);
      expect(Math.abs(p.y)).toBeLessThan(1);
    }
  }
  // From the red side the audience is on the right.
  expect(onScreen(driverView(biobuzz, 'red'), [0, -40, 0]).x).toBeGreaterThan(0);
  expect(onScreen(driverView(biobuzz, 'blue'), [0, -40, 0]).x).toBeLessThan(0);
});

test.each([0, 90, 180, 215])('chase view stays behind a robot heading %i degrees', (headingDegrees) => {
  const pose = chaseView({ x: 10, y: -20, headingDegrees });
  const a = (headingDegrees * Math.PI) / 180;
  const ahead = (pose.position[0] - 10) * Math.cos(a) + (pose.position[1] + 20) * Math.sin(a);
  expect(ahead).toBeCloseTo(-46);
  expect(onScreen(pose, [10, -20, 0]).y).toBeLessThan(0);
});

test('free view starts with the whole field in front of it', () => {
  for (const x of [-70, 70]) for (const y of [-70, 70]) expect(onScreen(freeViewStart(), [x, y, 0]).z).toBeLessThan(1);
});
