/** Reads EXAMPLE-MATCHES.md. */
import { FLOWERS, MATCH } from '../../src/season/biobuzz';
import { LINES, type LineId } from '../../src/season/biobuzz.scoring';
import type { Alliance } from '../../src/season/types';

export type ExampleAction =
  | { do: 'launch'; by: Alliance; count: number; what: 'pollen' | 'nectar' }
  | { do: 'flower'; by: Alliance; count: number; what: 'pollen' | 'nectar'; flower: number }
  | { do: 'unflower'; by: Alliance; count: number; flower: number }
  | { do: 'garden'; by: Alliance; count: number; what: 'pollen' | 'nectar'; garden: Alliance }
  | { do: 'ungarden'; by: Alliance; count: number; garden: Alliance }
  | { do: 'leave' | 'park' | 'away'; by: Alliance; robot: number }
  | { do: 'foul'; by: Alliance; count: number; size: 'minor' | 'major' }
  | { do: 'end' };

export interface Example {
  title: string;
  /** `at` is seconds since the match started. */
  events: { at: number; text: string; action: ExampleAction }[];
  /** Points worked out by hand. Lines that are not listed are 0. */
  expected: Record<Alliance, Partial<Record<LineId, number>> & { total: number }>;
}

export const AUTO_END = MATCH.autoSeconds;
export const MATCH_END = MATCH.autoSeconds + MATCH.transitionSeconds + MATCH.teleopSeconds;

const COLOR = '(red|blue)';
const BALL = '(pollen|nectar)';
const flowerIndex = (name: string) => {
  const i = FLOWERS.findIndex((f) => f.name.toLowerCase() === `${name} flower`);
  if (i < 0) throw new Error(`There is no ${name} flower`);
  return i;
};

const WORDING: readonly [RegExp, (m: string[]) => ExampleAction][] = [
  [new RegExp(`^${COLOR} launches (\\d+) ${BALL} into its hive$`), (m) => ({ do: 'launch', by: m[1] as Alliance, count: +m[2]!, what: m[3] as 'pollen' })],
  [new RegExp(`^${COLOR} puts (\\d+) ${BALL} in the (.+) flower$`), (m) => ({ do: 'flower', by: m[1] as Alliance, count: +m[2]!, what: m[3] as 'pollen', flower: flowerIndex(m[4]!) })],
  [new RegExp(`^${COLOR} takes (\\d+) pollen from the (.+) flower$`), (m) => ({ do: 'unflower', by: m[1] as Alliance, count: +m[2]!, flower: flowerIndex(m[3]!) })],
  [new RegExp(`^${COLOR} puts (\\d+) ${BALL} in the ${COLOR} garden$`), (m) => ({ do: 'garden', by: m[1] as Alliance, count: +m[2]!, what: m[3] as 'pollen', garden: m[4] as Alliance })],
  [new RegExp(`^${COLOR} takes (\\d+) pollen from the ${COLOR} garden$`), (m) => ({ do: 'ungarden', by: m[1] as Alliance, count: +m[2]!, garden: m[3] as Alliance })],
  [new RegExp(`^${COLOR} robot ([12]) leaves the wall$`), (m) => ({ do: 'leave', by: m[1] as Alliance, robot: +m[2]! })],
  [new RegExp(`^${COLOR} robot ([12]) parks$`), (m) => ({ do: 'park', by: m[1] as Alliance, robot: +m[2]! })],
  [new RegExp(`^${COLOR} robot ([12]) drives away$`), (m) => ({ do: 'away', by: m[1] as Alliance, robot: +m[2]! })],
  [new RegExp(`^${COLOR} gets (\\d+) (minor|major) fouls?$`), (m) => ({ do: 'foul', by: m[1] as Alliance, count: +m[2]!, size: m[3] as 'minor' })],
  [/^the match ends$/, () => ({ do: 'end' })],
];

function readAction(text: string): ExampleAction {
  for (const [pattern, build] of WORDING) {
    const m = pattern.exec(text);
    if (m) return build(m);
  }
  throw new Error(`The example matches do not know the event "${text}"`);
}

function readTime(text: string): number {
  const m = /^(auto|teleop) (\d):(\d\d)$/.exec(text);
  if (!m) throw new Error(`"${text}" is not a time like "teleop 1:20"`);
  const left = +m[2]! * 60 + +m[3]!;
  return m[1] === 'auto' ? AUTO_END - left : MATCH_END - left;
}

export function readExamples(markdown: string): Example[] {
  return markdown.split(/^## (?=\d+\. )/m).slice(1).map((section) => {
    const [title, ...lines] = section.split('\n');
    const rows = lines.filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.replaceAll('*', '').trim()));
    const example: Example = { title: title!, events: [], expected: { red: { total: NaN }, blue: { total: NaN } } };
    let table = '';
    for (const [first, second, third] of rows) {
      if (first === 'When' || first === 'Points') table = first;
      else if (/^-+$/.test(first!)) continue;
      else if (table === 'When') example.events.push({ at: readTime(first!), text: second!, action: readAction(second!) });
      else {
        const id = first === 'Total' ? 'total' : (Object.keys(LINES) as LineId[]).find((k) => LINES[k] === first);
        if (!id) throw new Error(`"${first}" in "${title}" is not a line on the scoreboard`);
        example.expected.red[id] = Number(second);
        example.expected.blue[id] = Number(third);
      }
    }
    return example;
  });
}
