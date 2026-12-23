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

## Next

**Stage 2: Driving.** It needs these numbers from the real robot:
- Top speed forward and sideways
- Time to reach full speed
- Stopping distance from full speed
- Weight

## Known bugs and limits

- Nothing moves yet. The hives stay in their starting positions and the balls have no physics.
- The see-through 18 inch box is a stand-in so the chase view has something to follow. Stage 2 replaces it.
- The dev server set up in `.claude/launch.json` uses port 5178 and will not start if another program has that port. `npm run dev` picks a free one.
- `npm run build` warns that the main file is over 500 kB. That is mostly Three.js and does no harm.

## Commands

| Command | What it does |
|---|---|
| `npm install` | First-time setup |
| `npm run dev` | Runs the simulator and prints its address |
| `npm test` | Runs all tests, including the manual checks |
| `npm run build` | Checks types and makes a finished copy in `dist` |

## New season

Copy `src/season/biobuzz.ts` and `src/season/biobuzz.checks.ts`, fill in the new numbers, and change `src/season/index.ts` to use them.
