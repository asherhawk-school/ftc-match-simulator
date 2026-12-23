import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { tagCells } from '../src/field/apriltag';
import { buildField } from '../src/field/buildField';
import { FieldProbe } from '../src/field/check';
import { biobuzz, HIVE_TIP_LOADS, POINTS, RANKING } from '../src/season/biobuzz';

const field = buildField(biobuzz);
const probe = new FieldProbe(field);
const near = (actual: number, expected: number, within = 0.05) =>
  expect(Math.abs(actual - expected), `${actual} should be near ${expected}`).toBeLessThanOrEqual(within);
const place = (name: string) => field.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());

describe('positions measured in the official CAD', () => {
  test.each([
    ['flower-red', -68.06, -23.39], ['flower-audience', 23.39, -68.06],
    ['flower-blue', 68.06, 23.39], ['flower-far', -23.39, 68.06],
  ])('%s', (name, x, y) => {
    near(place(name).x, x);
    near(place(name).y, y);
  });

  test.each([
    ['loading-zone-red', -70.101, -59.101, 23.907, 46.599],
    ['loading-zone-blue', 59.101, 70.101, -46.599, -23.907],
    ['garden-red', -70.101, -47.409, -70.101, -68.101],
    ['garden-blue', 47.409, 70.101, 68.101, 70.101],
    ['alliance-area-red', -125.65, -71.61, -48.418, 48.418],
    ['alliance-area-blue', 71.61, 125.65, -48.418, 48.418],
  ])('%s', (name, x0, x1, y0, y1) => {
    const b = probe.box(name);
    near(b.min.x, x0); near(b.max.x, x1); near(b.min.y, y0); near(b.max.y, y1);
  });

  test('the wall top and the end of the red arm', () => {
    near(probe.box('perimeter').max.z, 11.644);
    // CAD point on the plug in the raised red arm: 19.494 toward the audience, 53.228 up.
    const arm = probe.points('hive-red/audience-arm');
    expect(Math.min(...arm.map((p) => Math.hypot(p.y + 19.494, p.z - 53.228)))).toBeLessThan(0.25);
  });
});

describe('start of a match', () => {
  test('red is raised on the audience side and blue on the far side', () => {
    const openingY = (id: string) => {
      const [, , a] = probe.points(id);
      return a!;
    };
    expect(openingY('hive-red/audience-floor').z).toBeGreaterThan(openingY('hive-red/scoring-floor').z);
    expect(openingY('hive-blue/scoring-floor').z).toBeGreaterThan(openingY('hive-blue/audience-floor').z);
  });

  test('pollen is split 16 in flowers, 8 in gardens, 16 for robots', () => {
    const count = (start: string) => probe.meshes().filter((m) => m.name.startsWith(start) && m.userData.scoring === 'pollen').length;
    expect([count('flower-'), count('garden-pollen-'), count('preload-pollen-')]).toEqual([16, 8, 16]);
  });

  test.each(['red', 'blue'])('%s has 3 nectar in its raised cell and 5 in its tray', (a) => {
    const count = (start: string) => probe.meshes().filter((m) => m.name.startsWith(start) && m.userData.scoring === `nectar-${a}`).length;
    expect([count(`hive-${a}/`), count(`tray-${a}/`)]).toEqual([3, 5]);
    const cell = a === 'red' ? 'audience' : 'scoring';
    const inside = probe.localBox(`hive-${a}/${cell}-floor`, `hive-${a}/${cell}-roof-left`, `hive-${a}/${cell}-roof-right`).expandByScalar(0.01);
    for (const i of [1, 2, 3]) expect(inside.containsBox(probe.localBox(`hive-${a}/nectar-${i}`))).toBe(true);
  });

  test('no two balls overlap', () => {
    const balls = probe.meshes().filter((m) => m.userData.scoring).map((m) => ({
      name: m.name, at: m.getWorldPosition(new THREE.Vector3()), r: probe.size(m.name).z / 2,
    }));
    expect(balls).toHaveLength(56);
    balls.forEach((a, i) => balls.slice(i + 1).forEach((b) => {
      expect(a.at.distanceTo(b.at) - a.r - b.r, `${a.name} and ${b.name}`).toBeGreaterThan(-0.02);
    }));
  });

  test('pollen can leave the bottom of a flower and nectar cannot', () => {
    const gap = probe.box('flower-red/ring-middle').min.z - probe.box('flower-red/ring-lower').max.z;
    expect(probe.size('flower-red/pollen-1').z).toBeLessThan(gap);
    expect(probe.size('tray-red/nectar-1').z).toBeGreaterThan(gap);
  });

  test('the example robot start is legal under G304', () => {
    const { startSize, exampleStart } = biobuzz.robot;
    for (const a of ['red', 'blue'] as const) {
      const { x, y } = exampleStart[a];
      const half = startSize[0] / 2;
      const robot = new THREE.Box3(new THREE.Vector3(x - half, y - half, 0), new THREE.Vector3(x + half, y + half, startSize[2]));
      near(Math.max(Math.abs(robot.min.x), Math.abs(robot.max.x)), biobuzz.field.insideHalf, 0.001);
      expect(a === 'red' ? robot.max.x < 0 : robot.min.x > 0).toBe(true);
      for (const name of [`loading-zone-${a}`, 'flower-red', 'flower-blue', 'hive-frame', `garden-${a}`]) {
        expect(robot.intersectsBox(probe.box(name)), `${a} robot and ${name}`).toBe(false);
      }
    }
  });
});

describe('AprilTags', () => {
  test('ids run in the order of figure 9-17, seen from above', () => {
    const row = (ids: number[], hive: string) => ids
      .map((id) => ({ id, x: place(`hive-${hive}/tag-${id}`).x })).sort((a, b) => a.x - b.x).map((t) => t.id);
    expect(row([30, 31, 32, 33], 'red')).toEqual([33, 32, 31, 30]);
    expect(row([34, 35, 36, 37], 'red')).toEqual([34, 35, 36, 37]);
    expect(row([42, 43, 44, 45], 'blue')).toEqual([45, 44, 43, 42]);
    expect(row([38, 39, 40, 41], 'blue')).toEqual([38, 39, 40, 41]);
  });

  test('far side holds 30 to 33 and 42 to 45', () => {
    for (const id of [30, 33]) expect(place(`hive-red/tag-${id}`).y).toBeGreaterThan(0);
    for (const id of [42, 45]) expect(place(`hive-blue/tag-${id}`).y).toBeGreaterThan(0);
    for (const id of [34, 37]) expect(place(`hive-red/tag-${id}`).y).toBeLessThan(0);
    for (const id of [38, 41]) expect(place(`hive-blue/tag-${id}`).y).toBeLessThan(0);
  });

  test('every tag faces down, with its bottom edge toward the field center', () => {
    for (const mesh of probe.meshes().filter((m) => m.userData.partId.startsWith('tag-'))) {
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion);
      near(out.z, -1, 0.001);
      expect(Math.sign(up.y)).toBe(Math.sign(mesh.position.y));
    }
  });

  test('patterns are 8 by 8 with a black border and are all different', () => {
    const seen = new Set<string>();
    for (let id = 30; id <= 45; id++) {
      const rows = tagCells(id);
      rows.forEach((row, y) => row.forEach((white, x) => {
        if (x === 0 || y === 0 || x === 7 || y === 7) expect(white).toBe(false);
      }));
      seen.add(JSON.stringify(rows));
    }
    expect(seen.size).toBe(16);
  });
});

test('point values match tables 10-2, 10-3 and 10-4', () => {
  expect(POINTS).toEqual({
    leaveAuto: 3, parkAuto: 5, parkTeleop: 5, hiveTip: 20, ballInUpwardCell: 2, ballInOwnedFlower: 2,
    bottomNectarBonus: 5, ballInGarden: 1, minorFoul: 5, majorFoul: 20,
  });
  expect([RANKING.win, RANKING.tie, RANKING.swarm.leaveAndParkPoints, RANKING.pollinator1.tips, RANKING.pollinator2.tips]).toEqual([3, 1, 16, 4, 7]);
  expect(HIVE_TIP_LOADS).toEqual([{ pollen: 8, nectar: 0 }, { pollen: 3, nectar: 3 }]);
});
