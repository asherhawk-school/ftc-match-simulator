import { expect, test } from 'vitest';
import { buildField } from '../src/field/buildField';
import { runChecks } from '../src/field/check';
import { biobuzz } from '../src/season/biobuzz';
import { biobuzzChecks } from '../src/season/biobuzz.checks';

const results = runChecks(biobuzzChecks, buildField(biobuzz));

test.each(results.map((r) => [`${r.check.group}: ${r.check.name} (${r.check.source})`, r] as const))('%s', (_, r) => {
  expect(r.status, `manual ${r.check.manual}, model ${r.measured.toFixed(3)}`).not.toBe('wrong');
});

test('only the inside wall distance follows the CAD instead of the manual', () => {
  expect(results.filter((r) => r.status === 'follows-cad').map((r) => r.check.name)).toEqual([
    'Inside of walls, left to right', 'Inside of walls, audience to far',
  ]);
});

test('the checks notice when the model is wrong', () => {
  const field = buildField(biobuzz);
  field.getObjectByName('hive-red')!.rotation.x *= 0.9;
  field.getObjectByName('hive-blue')!.position.x += 1.5;
  field.getObjectByName('flower-far/ring-top')!.position.z += 0.5;
  field.getObjectByName('tray-blue/nectar-1')!.removeFromParent();
  const wrong = runChecks(biobuzzChecks, field).filter((r) => r.status === 'wrong').map((r) => r.check.name);
  expect(wrong).toEqual(expect.arrayContaining([
    'Hive tilt, red', 'Raised opening, bottom, red', 'Hive center to center', 'Top height, far', 'Blue nectar count',
  ]));
});
