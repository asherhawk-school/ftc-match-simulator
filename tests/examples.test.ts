import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { loadPhysics } from '../src/physics/world';
import { LINES, type LineId } from '../src/season/biobuzz.scoring';
import { ALLIANCES } from '../src/season/biobuzz';
import { readExamples } from './support/examples';
import { FieldHand } from './support/fieldHand';

const examples = readExamples(readFileSync(new URL('../EXAMPLE-MATCHES.md', import.meta.url), 'utf8'));
beforeAll(loadPhysics);

test('there are example matches, and their hand totals add up', () => {
  expect(examples.length).toBeGreaterThanOrEqual(10);
  for (const { title, expected } of examples) {
    for (const a of ALLIANCES) {
      const { total, ...lines } = expected[a];
      expect(Object.values(lines).reduce((x, y) => x + y, 0), `${title}, ${a}`).toBe(total);
    }
  }
});

describe('playing them with real balls gives the score worked out by hand', () => {
  test.each(examples.map((e) => [e.title, e] as const))('%s', (_, example) => {
    const score = new FieldHand().play(example);
    for (const a of ALLIANCES) {
      const got = Object.fromEntries(score[a].lines.map((l) => [LINES[l.id], l.points]));
      const want = Object.fromEntries((Object.keys(LINES) as LineId[]).map((id) => [LINES[id], example.expected[a][id] ?? 0]));
      expect(got, a).toEqual(want);
      expect(score[a].total, a).toBe(example.expected[a].total);
    }
  });
});
