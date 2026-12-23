# Progress

Rules checked against: section 9 at Team Update 06, section 10 at Team Update 14 (read December 22, 2026).

## Done

**Stage 1: Field**
- The full BIOBUZZ field in 3D: tiles, walls, both hives, 4 flowers, gardens, loading zones, alliance areas, AprilTags 30 to 45, and all 56 balls where they start
- Camera views: red driver, blue driver, top, chase, free
- Measuring tool that snaps to named points and corners
- Manual check panel comparing 86 sizes on the 3D model with the manual
- All season numbers in `src/season/biobuzz.ts`

**"Done when" result:** 84 of 86 checks are within the manual's 1 inch tolerance. The other 2 are the field's inside width and depth, which follow FIRST's CAD (141.17) and not the manual's "approximately 144". That exception was agreed on December 22, 2026 (question 1 in [QUESTIONS.md](QUESTIONS.md)), so stage 1 is complete.

**Stage 2: Driving (built, not finished)**
- Mecanum robot driven by a gamepad or the keyboard, robot-relative or field-relative, with slow mode
- Motors that push less as they speed up, a battery that sags and drains, wheels that slip, and weight that takes time to stop
- Collisions with the walls, hive frame and flowers, using Rapier
- Robot screen: enter real measurements, see what the simulator does with them, and see which numbers are still placeholders

**"Done when" result:** not met yet. It needs measurements from the real robot, and your agreement that it feels right. What has been checked: the simulated robot lands within 3% of the numbers entered, for the placeholders and for 440 random believable robots (the plan allows 10%).

**Stage 3: Balls and scoring**
- All 56 balls are real physics objects. They roll, bounce, stack in flowers, and sleep when still
- Intake, launcher (with an optional turret) and flower placer, all adjustable under **Robot**, with warnings for settings that break a rule
- A dotted arc shows where the next ball would go. It turns green and thicker when it would land in your raised cell
- Hives that tip on the weight of the balls in them and drop everything out
- Flowers with stacked balls. Pollen can be taken from the bottom, and the highest nectar owns the flower
- Nectar brought in by the drive team, and balls that leave the field coming back
- A live score that follows section 10, shown as "if the match ended now"

**"Done when" result:** met. [EXAMPLE-MATCHES.md](EXAMPLE-MATCHES.md) has 10 matches worked out by hand, including a flower changing owner in the last second. A test reads that file, plays each match with real balls, and gets the exact score for all 10. The rules behind them were last compared with the official manual on December 22, 2026.

**Stage 1 sizes corrected during stage 3.** Both were flower parts that I had read wrong from the drawings:
- The pipes are 1.72 inches from the flower's center line, not 2.34
- The middle ring opening is 3.5 inches, not 3.73

## Next

1. Measure the real robot and enter the numbers under **Robot**. The screen explains each test. Stage 2 is still open until then.
2. Drive it with a real controller and say what feels wrong.
3. Check a few of the example matches by hand.
4. Then **Stage 4: Full matches**, or stage 5 first if helping the real robot matters most.

## Known bugs and limits

- **The robot's driving numbers are placeholders.** They are typical-sounding guesses, not from the manual or a real robot. Do not use the simulator to judge timing until they are replaced.
- No real controller has been tried. The gamepad code was tested with a simulated one.
- The battery and motor current values in `src/drive/model.ts` are guesses too.
- **Every intake, launcher, placer and ball number is a placeholder or a guess too.** Do not trust launch accuracy until it is checked with the real robot.
- There is no match clock and no foul detection until stage 4. So the live score leaves out autonomous points and fouls, counts flowers at any time, and lets you bring in nectar whenever you like.
- The intake never picks up the other alliance's nectar, or nectar from the bottom of a flower. A real robot could, and it would be a foul (G408, G418).
- Balls launch from the middle of the robot, in the order they were picked up.
- Pollen never jams inside a flower. Invisible guides above the middle ring make sure of it, because no source shows how the real ring does it (question 4).
- A ball counts as in a cell when its center is inside (question 8).
- Turning or driving into the hive frame has no penalty yet. In a match, ramming it can be a major foul (G417).
- The robot cannot tip over or ride up on anything.
- On a phone you need a controller. There are no touch controls.
- Robot numbers are saved in the browser, for one address. A different browser, or `npm run dev` picking a different port, starts from placeholders again.
- The dev server set up in `.claude/launch.json` uses port 5178 and will not start if another program has that port. `npm run dev` picks a free one.
- `npm run build` warns that the main file is large. That is mostly the physics and 3D libraries and does no harm.

## Commands

| Command | What it does |
|---|---|
| `npm install` | First-time setup |
| `npm run dev` | Runs the simulator and prints its address |
| `npm test` | Runs all tests, including the manual checks and example matches |
| `npm run build` | Checks types and makes a finished copy in `dist` |

## New season

Copy the `src/season/biobuzz*.ts` files, fill in the new numbers and rules, and change `src/season/index.ts` to use them. The files hold the field, the manual checks, how balls are counted, the points, and how the game's parts move.
