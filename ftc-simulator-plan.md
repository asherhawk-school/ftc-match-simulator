# FTC match simulator: build plan

**Goal:** Drive a virtual robot in full matches of the current season, design autonomous paths, test them, and export them as Java for the real robot.
**Season:** BIOBUZZ, 2026-2027.
**Type:** 3D browser app.

**First prompt for Claude Code:**
> Read ftc-simulator-plan.md. Then open the official manual links in it and check every rule and measurement listed. Tell me anything that changed. Then build stage 1 only, run the tests, commit, and stop.

## Rules for building
- One stage at a time. Do not start the next until every "Done when" item passes.
- Commit after each working feature. Keep a `PROGRESS.md` with what is done, what is next, and known bugs.
- Every field measurement and point value goes in `season/biobuzz.ts` with a comment naming the manual section it came from.
- Never guess a rule. If the manual is unclear, write it in `QUESTIONS.md` and ask.

## Official sources
The manual gets updated during the season, so check these first, every time:
- Field and scoring elements: https://ftc-resources.firstinspires.org/file/ftc/game/manual-09
- Match flow and points: https://ftc-resources.firstinspires.org/file/ftc/game/manual-10
- Full manual: https://ftc-resources.firstinspires.org/ftc/game/cm-html
- Team updates: https://ftc-resources.firstinspires.org/ftc/game/tu-combined
- Robot code: https://github.com/FIRST-Tech-Challenge/FtcRobotController

The facts below were read on December 22, 2026, from section 9 (update 06) and section 10 (update 14).

## The game in short

**Match:** two alliances of two robots. 30 seconds of autonomous, 8 seconds of transition, then 2 minutes of driver control.

**Balls**
| Ball | Size | Count | Where they start |
|---|---|---|---|
| Pollen (yellow) | about 2.8 in | 40 | 4 in each of 4 flowers, 4 in each garden, 4 preloaded in each robot |
| Nectar (red and blue) | about 3.6 in | 8 per color | 3 in each alliance's upward cell, 5 with each alliance's drive team |

**Field:** 144 x 144 in, made of 36 foam tiles.
| Part | What it is |
|---|---|
| Hive | Each alliance has one in the center structure, on a pivot about 44 in high. It has two cells and flips between two positions |
| Cell | A bucket with an opening about 20 x 14 in and 12 in deep. One faces up, one down |
| Flower | 4 on the walls. Balls go in the top, about 21.5 in up. Pollen can be taken out from the bottom |
| Garden | A narrow taped strip in opposite corners |
| Loading zone | About 23 x 11 in, used for parking |

**Points**
| Action | Autonomous | Driver control |
|---|---|---|
| Leave the wall | 3 | - |
| Park in loading zone | 5 | 5 |
| Hive tip | 20 | 20 |
| Ball left in an upward cell at the end | - | 2 |
| Each ball in a flower you own | - | 2 |
| Bottom nectar bonus | - | 5 |
| Each ball in your garden | - | 1 |

**Rules that shape the simulator**
- A tip only counts from launching balls into the upward cell.
- Each tip lets the alliance bring in one of its 5 nectar. All the rest can come in with 60 seconds left.
- Flowers only score in the last 60 seconds. The highest nectar decides who owns the flower.
- Fouls give the other alliance 5 points (minor) or 20 points (major).
- Ranking points at most events: 3 for a win, 1 for a tie, 1 for 16+ leave and park points, 1 for 4 tips, and 1 more for 7 tips.

**Not in the text, so find it another way**
- Ball weights and bounce: weigh and drop-test real ones
- How many balls make a hive tip: test on a real or practice field
- Exact positions of everything: read the drawings in section 9
- The full AprilTag ID map: Figure 9-17. Tags are in groups of four under each cell
- Robot size, motor, and servo limits: the robot rules section

Until they are measured, keep these as clearly marked guesses that can be changed in a settings panel.

## Tech
| Part | Choice |
|---|---|
| Language and build | TypeScript, Vite |
| Graphics | Three.js |
| Physics | Rapier 3D |
| Controllers | Browser Gamepad API, with keyboard as backup |
| Path editor | 2D canvas, linked to the 3D view |
| Export | Java text templates, compiled against the real SDK to check them |

Use the usual FTC units: inches, degrees in the interface, radians in code, and the field center as zero. Physics converts to meters inside.

## Core design

### Mecanum driving
Do not simulate the small rollers. Use the standard mecanum math:

```
frontLeft  = forward + strafe + turn
backLeft   = forward - strafe + turn
frontRight = forward - strafe - turn
backRight  = forward + strafe - turn
```

Divide all four by the largest value if it is above 1. Then add what makes a real robot feel real:
- Motors lose torque as they speed up, and weaken as the battery drops
- Strafing is slower than driving forward
- Wheels slip if you accelerate too hard
- The robot has weight, so it takes time to stop

**Calibration screen:** enter numbers from your real robot, such as top speed forward, top speed sideways, time to full speed, stopping distance, and weight. The simulator matches them.

### Customizable robot
- Size, weight, wheel size, motor choice, gear ratio
- Intake: which side, width, time per ball, how many it holds
- Launcher: speed, angle, time between shots, accuracy, optional turret
- Flower placer: height, time per ball
- Your hardware names, so exported code matches your robot configuration
- Warnings when a setting breaks a robot rule

### Autonomous path editor
- Click to add points on the field. Drag curves and set the direction the robot faces.
- Add actions along the path: intake on, launch, wait, place.
- A timeline shows the full 30 seconds.
- A ghost robot shows the plan and a solid one shows what really happens.
- Mirror a path for the other alliance.
- Run it 100 times with small random errors in starting position, battery, and wheel slip. Show how often it works and where it fails.

## Stages

### Stage 1: Field
- Full BIOBUZZ field to scale, with every element
- Camera views: driver station, top, chase, free
- Measuring tool for checking distances
- Season data in its own file, so next year's game is a new file and not a rewrite

**Done when:** every measurement matches the manual within its stated 1 inch tolerance.

### Stage 2: Driving
- Mecanum model, gamepad, robot-relative and field-relative driving, slow mode
- Collisions with walls and the hive structure
- Calibration screen

**Done when:** simulated top speed, strafe speed, and stopping distance are within 10% of numbers you measured, and you agree it feels right.

### Stage 3: Balls and scoring
- 56 balls with intake, holding, and launching
- Hive tipping, flowers with stacked balls, gardens
- Automatic scoring that follows the manual

**Done when:** a set of written example matches each gives the exact score you worked out by hand, including flower ownership changing at the last second.

### Stage 4: Full matches
- Match timer with autonomous, transition, and driver control
- 3 computer robots: a partner and two opponents, with easy, medium, and hard settings
- Nectar entering on tips and in the last 60 seconds
- Common foul detection, ranking points, and a results screen
- Match replay

**Done when:** you can play a full match from start to final score, and 100 automatic matches finish with no errors.

### Stage 5: Path editor
- Everything in the path editor section above
- Save, load, copy, and share paths as files

**Done when:** you can design an autonomous that leaves, tips the hive, and parks, and see its success rate.

### Stage 6: Java export
Export files that go straight in your `TeamCode` folder:
- `BioBuzzAuto_Name.java`, an autonomous OpMode with your path and actions
- `PathFollower.java`, with no extra library needed
- `RobotHardware.java`, using your hardware names and empty methods for your own mechanisms
- `PoseSource.java`, so you can plug in odometry pods or wheel encoders

The simulator must run the same path-following math as the Java.

SDK notes from December 2026:
- Version 12.0 is the BIOBUZZ release. It needs Android Studio Narwhal 3 Feature Drop or newer.
- It added AprilTag clusters, which stops older AprilTag code from compiling. Exported code must use the new version.

**Done when:** exported code compiles against the current SDK in an automatic test, and the Java and simulator give the same motor powers for the same recorded inputs.

### Stage 7: Real robot test
1. Put the robot on blocks with the wheels off the ground. Check that each wheel spins the right way.
2. Drive one straight 24-inch path at 30% power, with someone ready to press stop.
3. Try a turn, a strafe, then a curve.
4. Compare where it really ended up with the simulator, and update the calibration.
5. Only then try the full autonomous at full speed.

**Done when:** the real robot ends within 3 inches of the simulated position on a simple path.

### Stage 8: Practice tools
- Drills: cycle time, launch accuracy, last 60 seconds
- Graphs of your cycles and scores over time
- Strategy testing, such as "Is it better to tip again or fill a flower with 40 seconds left?"
- Two people driving on one computer

**Done when:** you can finish a practice session and see what to improve.

## Risks
| Risk | Plan |
|---|---|
| Rules change mid-season | All rules in one file, with a note of which update it matches |
| Simulator does not match reality | Calibrate with real measurements. Do not trust launch accuracy until it is tested |
| Exported code moves the robot dangerously | Low-power first run, wheels up, time limits in the code, stop when the OpMode stops |
| Ball physics is slow | Put resting balls to sleep and use simple shapes |
| Not finished in time to help | Do stages 1, 2, 5, and 6 first |

## If you run short on usage
For helping your real robot this season, the best order is 1, 2, 5, 6, 7. For fun matches, it is 1, 2, 3, 4.

FIRST also lists its own FTC SIM on the season page (https://www.firstinspires.org/programs/ftc/game-and-season). Look at it before you start, so you build what it is missing.
