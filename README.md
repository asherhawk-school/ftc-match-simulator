# FTC match simulator

A 3D simulator for BIOBUZZ, the 2026-2027 FIRST Tech Challenge game. Drive a robot in full matches, design an autonomous, see how often it works, and export it as Java for a real robot.

**Try it:** https://asherhawk-school.github.io/ftc-match-simulator/

Press **Watch it intake and shoot** to see the robot pick up pollen and tip the hive by itself. Press any drive key to take over.

## What it does

- **Drive:** the full field with all 56 balls, hives that tip, flowers that fill up, and a live score.
- **Match:** a whole match with computer robots on easy, medium or hard. It has fouls, ranking points and a replay, and two people can drive on one computer.
- **Auto:** draw a path on the field, add actions, and run it 100 times with small random errors to see how often it works.
- **Java export:** six files for your `TeamCode` folder, made for version 12.0 of FIRST's robot SDK.
- **Practice:** three drills, graphs of your progress, and a test of which plan scores more at the end of a match.

## Controls

| | Keyboard | Controller |
|---|---|---|
| Move | `W` `A` `S` `D` | Left stick |
| Turn | `Q` `E` | Right stick |
| Slow | Hold `Shift` | Hold a bumper |
| Intake | `I` (on or off) | Hold left trigger, or `X` |
| Launch | Hold `Space` | Right trigger |
| Place pollen or nectar in a flower | `O` or `P` | `A` or `B` |
| Bring in nectar | `N` | `Y` |
| Robot-relative or field-relative | `F` | Back |
| Start over | `R` | Start |

It needs a computer. On a phone you need a controller, because there are no touch controls.

## The robot

It starts with goBILDA's [mecanum StarterBot](https://www.gobilda.com/ftc-starterbot-with-mecanum-wheels-resource-guide-2026-2027/), a kit robot anyone can buy. **Robot** shows every number and where it came from. Choose **Placeholder robot** there for one that can also place balls in flowers, or type in your own robot's numbers.

| Number | Value | Source |
|---|---|---|
| Top speed | 60.6 in/s forward, 50.6 in/s sideways | Measured by Team 38063 |
| Stopping distance | 9.3 in | Worked out from Team 38063's braking measurements |
| Time per shot | 0.7 s | Timed by Team 38063 |
| Size | 16.9 x 18.0 x 15.1 in | Team 38063's tape measure, drawing and CAD |
| Launch speed and angle | 215 in/s at 69° | Estimate that fits where Team 38063 scores from |
| Weight, turning speed, time to full speed, pickup time | see **Robot** | Estimates |

Thank you to [Team 38063](https://github.com/XrxcGH/FTC_2026_2027_Team38063) for sharing their code. They did not work on this project.

## The balls

| | Pollen | Nectar | Source |
|---|---|---|---|
| Diameter | 2.8 in | 3.6 in | Competition Manual 9.8 |
| Weight | 0.055 lb (25 g) | 0.091 lb (41 g) | [AndyMark](https://andymark.com/products/biobuzz-scoring-elements), who sell the official balls |
| Bounce after a 36 in drop | 8 in | 8 in | **Guess.** Nobody has published a test |

A hive takes 4.5 seconds to tip here. That is an estimate from two teams that timed real ones.

## How far to trust it

- The field matches the official manual within 1 inch, except its inside width. That follows FIRST's CAD (141.17 in), where the manual says "approximately 144".
- The scoring gets 10 [example matches](EXAMPLE-MATCHES.md) exactly right. They were worked out by hand from the manual.
- **The exported Java has never run on a real robot.** It compiles, and its motor powers match the simulator's. Follow [REAL-ROBOT-TEST.md](REAL-ROBOT-TEST.md) in order, with the wheels off the ground first.
- Do not plan a real match around the scores or success rates until you have entered your own robot's numbers.

## Run it yourself

```bash
npm install
npm run dev
```

`npm test` runs the tests. Checking the exported Java also needs Java, an Android SDK, and `npm run sdk`, which downloads about 3 MB of FIRST's SDK.

It is written in TypeScript with [Three.js](https://threejs.org/), [Rapier](https://rapier.rs/) and Vite.

- [PROGRESS.md](PROGRESS.md): what is done, what is next, and known limits
- [QUESTIONS.md](QUESTIONS.md): rules the manual leaves open, and numbers still to measure
- [ftc-simulator-plan.md](ftc-simulator-plan.md): the original plan

This is a student project. It is not made or endorsed by FIRST, goBILDA or AndyMark. FIRST, FIRST Tech Challenge and BIOBUZZ are trademarks of FIRST.
