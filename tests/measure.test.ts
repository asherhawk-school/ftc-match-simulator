import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { topView } from '../src/camera/views';
import { buildField } from '../src/field/buildField';
import { centimeters, inches, measure, nearestOnScreen, tileAt } from '../src/measure/distance';
import { Picker } from '../src/measure/picker';
import { biobuzz } from '../src/season/biobuzz';

test('measures straight, along the floor and per axis', () => {
  expect(measure([0, 0, 0], [3, 4, 12])).toEqual({ straight: 13, floor: 5, dx: 3, dy: 4, dz: 12 });
  expect(inches(-0.001)).toBe('0.00');
  expect(centimeters(10)).toBe('25.40');
});

test('names tiles like figure 9-5', () => {
  expect(tileAt(biobuzz, -70, -70)).toBe('A1'); // red garden
  expect(tileAt(biobuzz, 60, 69)).toBe('F6'); // blue garden
  expect(tileAt(biobuzz, -65, 35)).toBe('A5'); // red loading zone
  expect(tileAt(biobuzz, 65, -35)).toBe('F2'); // blue loading zone
  expect(tileAt(biobuzz, 72, 0)).toBeNull();
});

test('snapping takes the closest candidate within reach', () => {
  const c = [{ value: 'a', screen: [0, 0] as const }, { value: 'b', screen: [6, 0] as const }];
  expect(nearestOnScreen(c, [5, 0], 10)).toBe('b');
  expect(nearestOnScreen(c, [50, 0], 10)).toBeNull();
});

describe('picking in the top view', () => {
  const size = { width: 1600, height: 1000 };
  const camera = new THREE.OrthographicCamera(-128, 128, 80, -80, 1, 1000);
  camera.up.set(...topView().up);
  camera.position.set(...topView().position);
  camera.lookAt(...topView().target);
  camera.updateMatrixWorld();
  const field = buildField(biobuzz);
  const picker = new Picker(field, biobuzz);
  const pixel = (x: number, y: number) => [((x + 128) / 256) * 1600, ((80 - y) / 160) * 1000] as const;
  const at = (x: number, y: number, snap = true) => picker.pick(...pixel(x, y), size, camera, snap);

  test('reads the exact position on a tile', () => {
    const pick = at(-40, -40, false)!;
    expect(pick.label).toBe('Tiles');
    expect(pick.point.distanceTo(new THREE.Vector3(-40, -40, 0))).toBeLessThan(0.001);
  });

  test('snaps to a flower opening, so flower to flower is right', () => {
    const a = at(-68.5, -23.8)!;
    const b = at(67.6, 23.9)!;
    expect(a.label).toBe('Red wall flower, top opening');
    expect(b.label).toBe('Blue wall flower, top opening');
    expect(measure([a.point.x, a.point.y, a.point.z], [b.point.x, b.point.y, b.point.z]).straight).toBeCloseTo(2 * Math.hypot(68.06, 23.39), 2);
  });

  test('landmarks move with the hive', () => {
    const before = picker.landmarkPoints.find((l) => l.name === 'Red audience cell, opening bottom')!.point.z;
    field.getObjectByName('hive-red')!.rotation.x *= -1;
    picker.refreshLandmarks();
    const after = picker.landmarkPoints.find((l) => l.name === 'Red audience cell, opening bottom')!.point.z;
    expect(before).toBeCloseTo(53.5, 2);
    expect(after).toBeLessThan(34);
  });
});
