import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { calibrate, FULL_SPEED } from '../src/drive/calibrate';
import type { DriveCommand } from '../src/drive/mecanum';
import { STEP } from '../src/drive/model';
import { buildField } from '../src/field/buildField';
import { DriveWorld, loadPhysics } from '../src/physics/world';
import { placeholderProfile, type RobotValues } from '../src/robot/profile';
import { startPose } from '../src/robot/start';
import { biobuzz, FLOWER, FRAME } from '../src/season/biobuzz';
import type { RobotPose } from '../src/season/types';

const field = buildField(biobuzz);
const placeholders = placeholderProfile().values;
const inside = biobuzz.field.insideHalf;
const STOP: DriveCommand = { forward: 0, strafe: 0, turn: 0 };
const FORWARD: DriveCommand = { forward: 1, strafe: 0, turn: 0 };
let world: DriveWorld;

beforeAll(loadPhysics);
afterEach(() => world.dispose());

function place(pose: RobotPose, change: Partial<RobotValues> = {}): DriveWorld {
  const values = { ...placeholders, ...change };
  world = new DriveWorld(biobuzz, field, calibrate(values).constants, values, pose);
  return world;
}
function run(command: DriveCommand, seconds: number): void {
  for (let t = 0; t < seconds - STEP / 2; t += STEP) world.step(command);
}

/** Furthest corner of the robot from the field center, along x and y. */
function reach({ length, width } = placeholders): { x: number; y: number } {
  const { x, y } = world.pose;
  const c = Math.abs(Math.cos(world.heading));
  const s = Math.abs(Math.sin(world.heading));
  return { x: Math.abs(x) + (length * c + width * s) / 2, y: Math.abs(y) + (length * s + width * c) / 2 };
}

describe('driving on the open field matches the numbers entered', () => {
  // The lane along the audience wall is clear from side to side.
  const lane = { x: -58, y: -45, headingDegrees: 0 };
  const robots: [string, Partial<RobotValues>][] = [
    ['placeholders', {}],
    ['slow and heavy', { topSpeed: 30, strafeSpeed: 22, turnSpeed: 110, timeToFull: 1.2, stopDistance: 9, weight: 42 }],
    ['fast and light', { topSpeed: 75, strafeSpeed: 60, turnSpeed: 380, timeToFull: 0.6, stopDistance: 20, weight: 18 }],
  ];

  test.each(robots)('forward speed, time to full speed and stopping distance: %s', (_, change) => {
    const values = { ...placeholders, ...change };
    place(lane, change);
    let time = 0;
    while (world.motion.forward < FULL_SPEED * values.topSpeed) {
      world.step(FORWARD);
      time += STEP;
      expect(time).toBeLessThan(5);
    }
    expect(Math.abs(time / values.timeToFull - 1)).toBeLessThan(0.05);
    // Not enough room to reach the last few percent, so scale the stop to the speed it had.
    const before = world.pose.x;
    const speed = world.motion.forward;
    run(STOP, 4);
    expect(world.motion.forward).toBe(0);
    const stopped = world.pose.x - before;
    expect(stopped).toBeLessThan(values.stopDistance);
    expect(stopped).toBeGreaterThan(0.85 * values.stopDistance * (speed / values.topSpeed) ** 2);
    expect(world.pose.y).toBeCloseTo(lane.y, 2);
  });

  test.each(robots)('strafe and turning speed: %s', (_, change) => {
    const values = { ...placeholders, ...change };
    place({ ...lane, headingDegrees: 90 }, change);
    let best = 0;
    for (let t = 0; t < 4 && world.pose.x < 55; t += STEP) {
      world.step({ forward: 0, strafe: 1, turn: 0 });
      best = Math.max(best, world.motion.strafe);
    }
    expect(best / values.strafeSpeed).toBeGreaterThan(0.95);
    expect(best / values.strafeSpeed).toBeLessThan(1.02);
    world.setPose({ x: 0, y: -45, headingDegrees: 0 });
    run({ forward: 0, strafe: 0, turn: 1 }, 2);
    expect(Math.abs(THREE.MathUtils.radToDeg(world.motion.turn) / values.turnSpeed - 1)).toBeLessThan(0.03);
    expect(Math.hypot(world.pose.x, world.pose.y + 45)).toBeLessThan(0.1);
  });
});

test('right on the stick moves the robot to its right, and clockwise turns it clockwise', () => {
  place({ x: 0, y: -45, headingDegrees: 0 });
  run({ forward: 0, strafe: 1, turn: 0 }, 0.3);
  expect(world.pose.y).toBeLessThan(-46);
  run({ forward: 0, strafe: 0, turn: 1 }, 0.2);
  expect(world.pose.headingDegrees).toBeLessThan(-3);
});

describe('collisions', () => {
  test.each([0, 90, 180, 270])('a wall stops the robot at full speed, heading %i', (headingDegrees) => {
    const a = THREE.MathUtils.degToRad(headingDegrees);
    place({ x: 42 * Math.cos(a) + 40 * Math.sin(a), y: 42 * Math.sin(a) - 40 * Math.cos(a), headingDegrees });
    let furthest = 0;
    for (let i = 0; i < 240; i++) {
      world.step(FORWARD);
      furthest = Math.max(furthest, reach().x, reach().y);
    }
    expect(furthest).toBeGreaterThan(inside - 0.2);
    expect(furthest).toBeLessThan(inside + 0.25);
    expect(world.motion.forward).toBeLessThan(1);
  });

  test('sliding along a wall while turning never goes through it', () => {
    place({ x: 0, y: -60, headingDegrees: 0 });
    for (let i = 0; i < 1500; i++) {
      const t = i * STEP;
      world.step({ forward: Math.sin(t * 1.3), strafe: 1, turn: Math.sin(t * 2.1) });
      expect(reach().x).toBeLessThan(inside + 0.4);
      expect(reach().y).toBeLessThan(inside + 0.4);
    }
  });

  test('the hive frame stops the robot from both sides', () => {
    for (const s of [-1, 1]) {
      place({ x: s * 48, y: 0, headingDegrees: s < 0 ? 0 : 180 });
      run(FORWARD, 2);
      // The robot's front ends at the foot of the frame.
      expect(Math.abs(world.pose.x) - placeholders.length / 2).toBeCloseTo(FRAME.width / 2, 0);
      if (s < 0) world.dispose();
    }
  });

  test('the robot fits through the middle of the hive frame, under the hives', () => {
    place({ x: 0, y: -45, headingDegrees: 90 });
    run(FORWARD, 1.6);
    expect(world.pose.y).toBeGreaterThan(20);
    expect(world.pose.x).toBeCloseTo(0, 1);
  });

  test('flowers stop the robot before it reaches the wall', () => {
    const flower = biobuzz.elements.find((e) => e.id === 'flower-red')!;
    place({ x: -40, y: flower.position![1], headingDegrees: 180 });
    run(FORWARD, 2);
    const front = world.pose.x - placeholders.length / 2;
    expect(front).toBeCloseTo(-(FLOWER.fromCenter - FLOWER.frontEdge), 0);
    expect(front).toBeGreaterThan(-inside + 4);
  });

  test('hitting a corner of the frame off center turns the robot', () => {
    place({ x: -(FRAME.width / 2 + 6), y: -48, headingDegrees: 90 });
    run(FORWARD, 1.5);
    expect(Math.abs(world.pose.headingDegrees - 90)).toBeGreaterThan(3);
  });

  test('pushing on a wall draws the battery down, and letting go lets it recover', () => {
    place({ x: inside - 9, y: -45, headingDegrees: 0 });
    run(FORWARD, 1);
    expect(world.battery.volts).toBeLessThan(11);
    run(STOP, 0.5);
    expect(world.battery.volts).toBeGreaterThan(13);
  });
});

test.each(['red', 'blue'] as const)('the %s start touches the wall without moving', (alliance) => {
  const pose = startPose(biobuzz, alliance, placeholders.length);
  place(pose);
  run(STOP, 1);
  expect(world.pose.x).toBeCloseTo(pose.x, 1);
  expect(world.pose.y).toBeCloseTo(pose.y, 2);
  expect(reach().x).toBeCloseTo(inside, 1);
});
