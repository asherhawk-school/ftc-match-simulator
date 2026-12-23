# Questions

Things the official manual does not settle. Section numbers are from the Competition Manual, read December 22, 2026 (section 9 at Team Update 06, section 10 at Team Update 14).

## Needs your answer

### 1. Is the field 141 or 144 inches across inside the walls?

- Section 9.2 says "approximately 144 in. by 144 in."
- FIRST's official CAD measures 141.17 inside the walls and about 143.2 outside. The tile seams are 23.5 apart, not 24.
- The manual's own zone sizes (about 23 and about 97, set by the seams) only fit 23.5 spacing.

**What the simulator does now:** follows the CAD, 141.17. This is the only place it is more than 1 inch from the manual.
**To settle it:** measure a real field from the inside of one wall to the inside of the opposite wall. The numbers to change are in `FIELD` in `src/season/biobuzz.ts`.

## Needed before stage 3 (balls and scoring)

### 2. Is there a penalty for putting pollen in a flower before the last 60 seconds?

- G410 only bans nectar: a major foul for each one.
- Section 10.5.2 says flower scoring cannot begin until one minute is left "per G410", and that anything scored earlier still counts but is "subject to penalties".
- It is not clear whether early pollen is penalized. This one is worth asking on FIRST's official Q&A.

### 3. How heavy and how bouncy are the balls?

- No official source gives either. The only clue is how field staff set the hive: 8 pollen tips it, and so does 3 nectar with 3 pollen. One pollen fewer in either case does not.
- Weigh about 10 of each ball and take the average. Drop each from 36 inches onto a field tile and record how high it bounces.
- `GUESSES` in `src/season/biobuzz.ts` is empty until then.

### 4. How tall is the pickup opening at the bottom of a flower?

- The manual gives 3.55 inches. The simulator measures that from the lower ring. The manual does not clearly say whether it is from the ring or from the tile.
- The middle ring opening (3.73) comes from one point in the CAD, so check it on a real flower too.

## Needed before stage 6 (Java export)

### 5. Which directions should the exported code use?

The simulator uses the CAD's directions: seen from the audience, x goes right toward blue, y goes away from the audience, and the center is zero. FTC libraries do not all agree on this. Which library or convention does your robot code use?

## Waiting on FIRST

### 6. Ranking point targets at FIRST Championship

Table 10-3 still says these will be announced. Regional championships use the same targets as other events: 16 leave and park points, 4 tips, 7 tips.

## Not official sizes

In `src/season/biobuzz.ts`, `LOOKS` marks parts sized only for appearance, and `Scaled from` marks sizes read off a drawing. They include the flower pipes, wall rail thickness, and the tray spots for nectar. Do not use them to design a robot.
