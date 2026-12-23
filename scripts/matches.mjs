// Plays many whole matches between computer robots and sums them up.
// npm run matches            100 matches
// npm run matches -- 20 2    20 matches, 2 at a time
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

const count = Number(process.argv[2] ?? 100);
const parts = Number(process.argv[3] ?? Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2))));
const played = [];
const problems = [];

function part(i) {
  return new Promise((resolve) => {
    const run = spawn('npx', ['vitest', 'run', 'tests/matches.test.ts', '--disable-console-intercept'], {
      env: { ...process.env, MATCHES: String(count), PART: `${i}/${parts}` }, shell: process.platform === 'win32',
    });
    let rest = '';
    const read = (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        if (line.startsWith('MATCH ')) {
          played.push(JSON.parse(line.slice(6)));
          console.log(`${played.length} of ${count}: match ${played.at(-1).i}, ${played.at(-1).red} ${played.at(-1).score[0]} to ${played.at(-1).score[1]} ${played.at(-1).blue}`);
        } else if (/×|Error|FAIL/.test(line)) problems.push(line);
      }
    };
    run.stdout.on('data', read);
    run.stderr.on('data', read);
    run.on('close', (code) => { if (code) problems.push(`Part ${i} ended with code ${code}`); resolve(); });
  });
}

await Promise.all(Array.from({ length: parts }, (_, i) => part(i)));
const average = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0).toFixed(1);
console.log(`\n${played.length} of ${count} matches finished. ${problems.length ? 'Problems:' : 'No errors.'}`);
for (const p of problems) console.log(p);
for (const skill of ['easy', 'medium', 'hard']) {
  const sides = played.flatMap((m) => [[m.red, 0], [m.blue, 1]].filter(([s]) => s === skill).map(([, side]) => ({ m, side })));
  const line = (id) => average(sides.map(({ m, side }) => m.lines[side][id]));
  console.log(`${skill.padEnd(7)} average ${average(sides.map(({ m, side }) => m.score[side])).padStart(5)} points: ${['leave', 'parkAuto', 'tips', 'cell', 'flowers', 'bottomNectar', 'garden', 'parkEnd', 'fouls'].map((id) => `${id} ${line(id)}`).join(', ')}`);
}
const fouls = {};
for (const f of played.flatMap((m) => m.fouls)) { const rule = f.split(' ').at(-1); fouls[rule] = (fouls[rule] ?? 0) + 1; }
console.log('Fouls:', JSON.stringify(fouls));
process.exitCode = problems.length || played.length < count ? 1 : 0;
