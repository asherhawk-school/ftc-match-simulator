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

**Stage 4: Full matches**
- Match clock with autonomous, transition and driver control. Nectar comes in on tips and in the last 60 seconds
- Computer partner and opponents on easy, medium or hard. Two people can drive on one computer
- Fouls (G402, G407, G410, G417, G421, G426), ranking points, a results screen and replay
- Your robot can also play the whole match by itself, or start with an auto you made

**"Done when" result:** met. A full match was played in the browser from start to final score, with the results, foul list, replay and a second driver checked. 100 automatic matches finished with no errors on commit `eb0abc9` (December 23, 2026, with the real ball weights), and a test plays 2 matches on every version. Average alliance score: easy 104, medium 162, hard 188.

**A robot that picks up and launches by itself**
- In **Drive**, press **Watch it intake and shoot**. Moving a stick or pressing a drive key takes over again
- The robot model has a spinning intake, a ball tray and a flywheel launcher with a hood
- The auto "Intake and shoot" launches 4 pollen, picks up 4 from each flower on its side, launches those and parks. It tips the hive twice and scores 48 points. With random errors, 91 of 100 runs did all of that (placeholder robot)

**A real robot and real ball weights (December 23, 2026)**
- The simulator starts with goBILDA's mecanum StarterBot. Each number on the **Robot** screen says where it came from: measured by Team 38063, published by goBILDA, or an estimate. Your own numbers go on top
- Ball weights are the ones AndyMark lists for the official balls. A hive now takes 4.5 seconds to tip, from two teams' timings, where it used to take 1
- The example autos move to where the robot's own launcher scores from, and work with an intake on any side
- The dotted arc no longer turns green for shots from the side that clip the rim of the cell. It was right about all 98 spots tried around the hive, with both robots
- With the StarterBot, "Intake and shoot" tipped the hive twice and parked in 92 of 100 runs with random errors. The other 8 tipped it once and still parked

**Stage 5: Path editor**
- Field map, curves, headings, actions, a timeline, warnings, mirroring, and saving and opening files
- "Run 100 times" with random errors, showing how often it works and where it fails

**"Done when" result:** met. The example "Tip and park" leaves, tips the hive and parks in 96 of 100 runs with the placeholder robot.

**Stage 6: Java export**
- Six files from the Auto screen, one at a time or as a zip: the auto, `RobotHardware`, `PathFollower`, `PoseSource`, `BioBuzzDrive` (driving with a controller) and `WheelCheck`
- Your motor and sensor names, wheel encoders or a goBILDA Pinpoint, and working code for the intake and launcher (or empty methods)
- Starts at 30% power, stops at 30 seconds, gives up on a stuck path, and turns everything off when the OpMode stops

**"Done when" result:** met. `tests/export.test.ts` compiles the exported files against the RobotCore and Hardware parts of SDK 12.0.0, then plays recorded runs through the Java. Its motor powers match the simulator's to within 0.000000001. The code has not run on a real robot.

**Stage 7: Real robot test (prepared, not done)**
- Four short test paths under **Add** on the Auto screen: straight, turn, strafe and curve, all at 30% power
- **Compare with your real robot** says whether it ended within 3 inches, and which number to correct
- The steps are in [REAL-ROBOT-TEST.md](REAL-ROBOT-TEST.md)

**"Done when" result:** not met. It needs the real robot.

**Stage 8: Practice tools**
- Drills for cycle time, launch accuracy and the last 60 seconds, each with advice on what to work on
- Graphs of your cycles, accuracy and scores. Matches you drive are added by themselves
- Strategy test: your robot plays the end of a match 12 times for each plan, and the answer says when it is too close to call

**"Done when" result:** met. A drill ends with a results screen that says what to improve.

## Next
1. Enter the real robot's driving numbers under **Robot**. That finishes stage 2.
2. Do the real robot test. That finishes stage 7.
3. Drop-test real balls, time a real hive, and measure the intake and launcher.
4. Answer the open questions in [QUESTIONS.md](QUESTIONS.md).

## Known bugs and limits

- **The robot's driving numbers are not yours.** Some are another team's measurements and some are estimates. Do not use the simulator to judge your timing until you enter your own.
- No real controller has been tried. The gamepad code was tested with a simulated one.
- The battery and motor current values in `src/drive/model.ts` are guesses too.
- The StarterBot's launch speed and angle are worked out from where Team 38063 scores, not measured. The scatter of its shots, its tire grip and the ball bounce are guesses. Do not trust launch accuracy until it is checked with a real robot.
- Computer robots still use the made-up placeholder robot.
- Drive mode has no match clock or fouls. Use Match mode for a full score.
- The intake never picks up the other alliance's nectar, or nectar from the bottom of a flower. A real robot could, and it would be a foul (G408, G418).
- Balls launch in the order they were picked up.
- The example autos look for a spot where your launcher reaches the raised cell. A very fast, flat launcher can still bounce balls back out, so check the success rate under **Auto**.
- Pollen never jams inside a flower. Invisible guides above the middle ring make sure of it, because no source shows how the real ring does it (question 4).
- A ball counts as in a cell when its center is inside (question 8).
- What counts as ramming the hive frame or pinning a robot is my reading of the rules, since the manual leaves it to the referee (question 9).
- The exported Java compiles and matches the simulator, but it has never run on a robot. Start with the wheels off the ground.
- The flywheel speed in the exported code is an estimate (question 5).
- Strategy tests are only as good as the numbers on the Robot screen. Do not plan a real match around them until those are measured.
- The robot cannot tip over or ride up on anything.
- On a phone you need a controller. There are no touch controls.
- Robot numbers, autos, hardware names and practice results are saved in the browser, for one address. A different browser, or `npm run dev` picking a different port, starts from the StarterBot again.
- The dev server set up in `.claude/launch.json` uses port 5178 and will not start if another program has that port. `npm run dev` picks a free one.

## Commands

| Command | What it does |
|---|---|
| `npm install` | First-time setup |
| `npm run dev` | Runs the simulator and prints its address |
| `npm test` | Runs all tests, including the manual checks, example matches and exported Java. Needs Java 8 or newer and an Android SDK for the Java part |
| `npm run matches` | Plays 100 automatic matches and prints the averages |
| `git push` to `main` | GitHub runs every test, then publishes the website. **Play 100 matches** on the Actions tab plays the automatic matches there |
| `npm run sdk` | Downloads the two parts of FIRST's SDK that the Java test needs, about 3 MB, into `.cache` |
| `npm run build` | Checks types and makes a finished copy in `dist` |

## New season

Copy the `src/season/biobuzz*.ts` files, fill in the new numbers and rules, and change `src/season/index.ts` to use them. The files hold the field, the manual checks, how balls are counted, the points, and how the game's parts move.
