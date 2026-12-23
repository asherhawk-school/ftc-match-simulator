import { beforeAll, expect, test } from 'vitest';
import { computerMatch } from '../src/match/lineup';
import type { Match } from '../src/match/match';
import { loadPhysics } from '../src/physics/world';
import type { Skill } from '../src/season';
import { biobuzz, FIELD } from '../src/season/biobuzz';
import { newSimulation } from './support/world';

/**
 * Whole matches between computer robots. `npm test` plays a few. `npm run
 * matches` plays 100, split over several processes: PART says which share.
 */
const COUNT = Number(process.env.MATCHES ?? 2);
const [PART, PARTS] = (process.env.PART ?? '0/1').split('/').map(Number) as [number, number];
const SKILLS: readonly Skill[] = ['easy', 'medium', 'hard'];
const numbers = Array.from({ length: COUNT }, (_, i) => i).filter((i) => i % PARTS === PART);

beforeAll(loadPhysics);

function check(match: Match): void {
  const { sim } = match;
  for (const { x, y } of sim.robots.map((r) => r.pose)) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(FIELD.insideHalf);
  for (const ball of sim.world.balls.all) {
    expect(ball.position.every(Number.isFinite), ball.id).toBe(true);
    if (ball.state === 'free') expect(ball.position[2], ball.id).toBeGreaterThan(0);
  }
  const held = sim.robots.flatMap((r) => r.held);
  expect(new Set(held).size).toBe(held.length);
  for (const r of sim.robots) expect(r.held.length).toBeLessThanOrEqual(4);
  const { red, blue } = match.result!.score;
  for (const side of [red, blue]) expect(side.total).toBe(side.lines.reduce((sum, l) => sum + l.points, 0));
}

test.for(numbers)('match %i finishes with a score', { timeout: 900_000 }, (i) => {
  const red = SKILLS[i % 3]!;
  const blue = SKILLS[Math.floor(i / 3) % 3]!;
  const match = computerMatch(newSimulation(), biobuzz, [red, blue], i + 1, { record: false });
  const { score, ranking, penalties } = match.playOut();
  check(match);
  if (process.env.MATCHES) {
    console.log(`MATCH ${JSON.stringify({ i, red, blue, score: [score.red.total, score.blue.total], ranking: [ranking.red.total, ranking.blue.total],
      lines: [score.red, score.blue].map((s) => Object.fromEntries(s.lines.map((l) => [l.id, l.points]))),
      fouls: penalties.filter((p) => p.size === 'minor' || p.size === 'major').map((p) => `${p.who} ${p.rule}`) })}`);
  }
});
