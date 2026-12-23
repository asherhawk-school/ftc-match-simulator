# Questions

Things the official manual does not settle. Section numbers are from the Competition Manual, read December 22, 2026 (section 9 at Team Update 06, section 10 at Team Update 14).

## Needed to finish stage 2 (driving)

### 7. How does your robot really drive?

The simulator now starts with goBILDA's [mecanum StarterBot](https://www.gobilda.com/ftc-starterbot-with-mecanum-wheels-resource-guide-2026-2027/). Its top speeds and stopping distance come from Team 38063's measurements, and its weight, turning speed and time to full speed are estimates. None of them are yours. Enter the real ones under **Robot**: top speed forward, top speed sideways, top turning speed, time to full speed, stopping distance, and weight.

## Still open about balls and scoring

### 2. Is there a penalty for putting pollen in a flower before the last 60 seconds?

- G410 only bans nectar: a major foul for each one.
- Section 10.5.2 says flower scoring cannot begin until one minute is left "per G410", and that anything scored earlier still counts but is "subject to penalties".
- It is not clear whether early pollen is penalized. This one is worth asking on FIRST's official Q&A.
- Match mode lists early pollen as a note and gives no penalty. None of the example matches place pollen early.

### 3. How bouncy are the balls, and how long does a hive take to tip?

- **Weight is answered (December 23, 2026).** [AndyMark](https://andymark.com/products/biobuzz-scoring-elements), who sell the official balls, list 0.055 lb for pollen and 0.091 lb for nectar. That is 0.88 and 1.456 oz, or about 25 and 41 g.
- Those weights fit how field staff set the hive: 8 pollen tips it, and so does 3 nectar with 3 pollen, but one pollen fewer does not. That only works if a nectar weighs 1.33 to 1.67 times a pollen, and AndyMark's weigh 1.65 times.
- **Bounce is still a guess: 8 inches after a 36 inch drop.** I found no published test. Other teams' simulators use guesses too. Drop each ball from 36 inches onto a field tile and record how high the bottom of the ball gets.
- **Tipping is an estimate: 4.5 seconds.** [Team 14343](https://www.chiefdelphi.com/t/ftc-14343-escape-velocity-biobuzz-build-thread/524080) timed 4.76 s from the last pollen landing to a scored tip, in one test. [Team 38063](https://github.com/XrxcGH/FTC_2026_2027_Team38063) plans for 5.5 s from the launch, and has seen 3.4 to 6.5. Film a few to check.

### 4. What does the bottom of a flower really look like?

- The manual gives 3.55 inches. The simulator measures that from the lower ring. The manual does not clearly say whether it is from the ring or from the tile.
- The middle ring opening is 3.5 inches here. That lets pollen through and stops nectar, which matches figure 10-5 and G418. Measure a real one.
- Take pollen out of a real flower a few times. Does the pollen above always drop, or does it sometimes jam? In the simulator it never jams.

### 8. How far into a cell must a ball be to count?

- The manual does not say how much of a ball has to be inside a raised cell. The simulator counts it when the ball's center is inside.
- It rarely matters, because balls settle at the bottom. It could for a ball resting on the rim of a full cell.

## Needed before the exported Java runs on your robot

### 5. Does the exported code match how your robot is built?

- The Java uses the field directions of FIRST's CAD: seen from the audience, x goes right toward blue, y goes away from the audience, and the center is zero. Headings are counterclockwise. It uses no path library, so this only matters if you mix it with code that uses other directions.
- Two ways of knowing where the robot is are included: drive wheel encoders with the hub's gyro, or a goBILDA Pinpoint with two pods. For anything else, write your own `PoseSource`.
- The working intake and launcher code is for one intake motor, one flywheel motor and one servo that pushes balls into the flywheel. If your robot is different, choose **Empty methods** and fill them in.
- The starting numbers under **Your robot's hardware** (motor names, wheel size, encoder counts, servo positions) are common ones, not yours.
- The flywheel speed is worked out from the launch speed, by assuming the ball leaves at half the speed of the wheel's edge. Test it.

## Guesses to replace when you know better

### 9. Where should the simulator be stricter or looser?

| Guess | Now | Where |
|---|---|---|
| Hitting the hive frame this fast is ramming (G417) | 35 in/s | `JUDGEMENT` in `src/season/biobuzz.ts` |
| Softer hits that together count as ramming | 3 within 5 seconds | `JUDGEMENT` |
| A robot is pinned when it tries to move but stays slower than this (G421) | 6 in/s | `JUDGEMENT` |
| How well easy, medium and hard computer robots drive and aim | see the file | `ABILITY` in `src/season/biobuzz.computer.ts` |
| Time a drive team needs to bring in nectar | 2 s after a tip, 1.2 s between two | `src/match/match.ts` |
| Random errors in "Run 100 times" | 0.5 in and 1° at the start, 40 to 100% battery, 2% slip, 2° gyro drift | **Size of the random errors** on the Auto screen |
| How far off the heading may be in the real robot test | 5° | `src/auto/realTest.ts` |

## Waiting on FIRST

### 6. Ranking point targets at FIRST Championship

Table 10-3 still says these will be announced. Regional championships use the same targets as other events: 16 leave and park points, 4 tips, 7 tips.

## Not official sizes

In `src/season/biobuzz.ts`, `LOOKS` marks parts sized only for appearance, and `Scaled from` marks sizes read off a drawing. They include the flower pipes, wall rail thickness, and the tray spots for nectar. Do not use them to design a robot.

## Settled

### 1. Is the field 141 or 144 inches across inside the walls?

**Answer (December 22, 2026): keep 141.17, from FIRST's official CAD.**

- Section 9.2 says "approximately 144 in. by 144 in.", but the CAD measures 141.17 inside the walls and about 143.2 outside. The tile seams are 23.5 apart, not 24.
- The manual's own zone sizes (about 23 and about 97, set by the seams) only fit 23.5 spacing.
- This is the only place the simulator is more than 1 inch from the manual. If a real field measures differently, change `FIELD` in `src/season/biobuzz.ts`.
