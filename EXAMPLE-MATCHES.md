# Example matches

Each match below was worked out by hand from section 10.5 of the manual. `npm test` then plays every one with real balls in the simulator and fails if any number is different.

**Please check the arithmetic in a few of them yourself.** You can also change one or add your own. Use the same wording as the events here, and the test will pick it up.

## What every match starts with

- **Hives:** each alliance's raised cell holds 3 of its nectar. If it never tips, that is 3 × 2 = 6 points at the end.
- **Gardens:** each holds 4 pollen, worth 4 × 1 = 4 points.
- **Flowers:** each holds 4 pollen. The lowest one sits below the middle ring, so only 3 of them count (figure 10-5). With no nectar in it, nobody owns the flower and it scores nothing.
- **Robots:** all four touch the wall.

A hive tips with 3 nectar and 3 pollen, or with 8 pollen. One pollen fewer does not tip it. When it tips, everything in the raised cell falls out. These matches do not say where fallen balls roll, so the test keeps them out of the gardens.

## 1. Nobody moves

| When | What happens |
|---|---|
| teleop 0:00 | the match ends |

| Points | Red | Blue | Working |
|---|---|---|---|
| Balls in raised cell | 6 | 6 | 3 nectar × 2 each |
| Balls in garden | 4 | 4 | 4 pollen × 1 each |
| **Total** | **10** | **10** | |

## 2. A tip in auto, and one pollen short of a tip

| When | What happens |
|---|---|
| auto 0:26 | red robot 1 leaves the wall |
| auto 0:26 | red robot 2 leaves the wall |
| auto 0:25 | blue robot 1 leaves the wall |
| auto 0:20 | red launches 3 pollen into its hive |
| auto 0:15 | blue launches 2 pollen into its hive |
| auto 0:03 | red robot 2 parks |
| teleop 1:50 | red robot 2 drives away |

| Points | Red | Blue | Working |
|---|---|---|---|
| Left the wall | 6 | 3 | 3 per robot: red 2, blue 1 |
| Parked after auto | 5 | 0 | red robot 2 |
| Hive tips | 20 | 0 | Red has 3 nectar + 3 pollen, so it tips. Blue has 3 + 2, so it does not |
| Balls in raised cell | 0 | 10 | Red's fell out. Blue keeps 5 balls × 2 |
| Balls in garden | 4 | 4 | |
| **Total** | **35** | **17** | 6 + 5 + 20 + 4, and 3 + 10 + 4 |

## 3. Tipping with pollen alone

After the first tip a cell starts empty, so the next tip takes 8 pollen.

| When | What happens |
|---|---|
| teleop 1:50 | red launches 3 pollen into its hive |
| teleop 1:45 | blue launches 3 pollen into its hive |
| teleop 1:20 | red launches 7 pollen into its hive |
| teleop 1:00 | blue launches 8 pollen into its hive |
| teleop 0:20 | blue launches 1 pollen into its hive |

| Points | Red | Blue | Working |
|---|---|---|---|
| Hive tips | 20 | 40 | Red 1, since 7 pollen is not enough. Blue 2 |
| Balls in raised cell | 14 | 2 | 7 × 2, and 1 × 2 |
| Balls in garden | 4 | 4 | |
| **Total** | **38** | **46** | |

## 4. Blue owns a flower

| When | What happens |
|---|---|
| teleop 0:50 | blue puts 1 nectar in the audience flower |
| teleop 0:30 | blue puts 2 pollen in the audience flower |

| Points | Red | Blue | Working |
|---|---|---|---|
| Balls in raised cell | 6 | 6 | |
| Balls in owned flowers | 0 | 12 | 3 starting pollen + 1 nectar + 2 pollen = 6 balls × 2 |
| Bottom nectar | 0 | 5 | Blue's is the only nectar, so it is also the lowest |
| Balls in garden | 4 | 4 | |
| **Total** | **10** | **27** | |

## 5. The same match, but red takes the flower in the last second

| When | What happens |
|---|---|
| teleop 0:50 | blue puts 1 nectar in the audience flower |
| teleop 0:30 | blue puts 2 pollen in the audience flower |
| teleop 0:01 | red puts 1 nectar in the audience flower |

| Points | Red | Blue | Working |
|---|---|---|---|
| Balls in raised cell | 6 | 6 | |
| Balls in owned flowers | 14 | 0 | Red's nectar is now highest, so red gets all 7 balls × 2 |
| Bottom nectar | 0 | 5 | Blue's nectar is still the lowest |
| Balls in garden | 4 | 4 | |
| **Total** | **24** | **15** | One nectar turned a 17 point loss into a 9 point win |

## 6. Taking pollen out of the bottom

| When | What happens |
|---|---|
| teleop 1:30 | red takes 4 pollen from the far wall flower |
| teleop 0:55 | red puts 1 nectar in the far wall flower |
| teleop 0:50 | red puts 2 pollen in the far wall flower |
| teleop 0:45 | blue puts 1 nectar in the red wall flower |
| teleop 0:40 | blue puts 1 nectar in the far wall flower |
| teleop 0:20 | red takes 2 pollen from the red wall flower |

| Points | Red | Blue | Working |
|---|---|---|---|
| Balls in raised cell | 6 | 6 | |
| Balls in owned flowers | 0 | 12 | Far: nectar resting in the middle ring + 2 pollen + nectar = 4 balls. Red wall: 2 pollen are left and the lowest does not count, so 1 pollen + 1 nectar = 2 balls. 6 × 2 |
| Bottom nectar | 5 | 5 | Red in the far wall flower, blue in the red wall flower |
| Balls in garden | 4 | 4 | |
| **Total** | **15** | **27** | |

## 7. Gardens belong to their color, whoever fills them

| When | What happens |
|---|---|
| teleop 1:20 | red puts 2 pollen in the blue garden |
| teleop 0:40 | blue puts 1 nectar in the red garden |
| teleop 0:20 | blue takes 2 pollen from the red garden |

| Points | Red | Blue | Working |
|---|---|---|---|
| Balls in raised cell | 6 | 6 | |
| Balls in garden | 3 | 6 | Red: 4 + 1 - 2. Blue: 4 + 2 |
| **Total** | **9** | **12** | |

## 8. A nectar in a flower too early

The referee's calls are written in, so this checks the points and not the foul detection. Match mode calls both of these fouls by itself.

| When | What happens |
|---|---|
| teleop 1:15 | blue gets 1 minor foul |
| teleop 1:10 | blue puts 1 nectar in the blue wall flower |
| teleop 1:10 | blue gets 1 major foul |

| Points | Red | Blue | Working |
|---|---|---|---|
| Balls in raised cell | 6 | 6 | |
| Balls in owned flowers | 0 | 8 | It still scores: 3 pollen + 1 nectar = 4 balls × 2 |
| Bottom nectar | 0 | 5 | |
| Balls in garden | 4 | 4 | |
| Opponent's fouls | 25 | 0 | 5 for entering a nectar early (G426) + 20 for placing it early (G410) |
| **Total** | **35** | **23** | |

## 9. A hive still tipping when time runs out

Scoring waits until everything stops moving, so this tip counts.

| When | What happens |
|---|---|
| teleop 0:10 | red robot 1 parks |
| teleop 0:10 | blue robot 1 parks |
| teleop 0:10 | blue robot 2 parks |
| teleop 0:01 | red launches 3 pollen into its hive |

| Points | Red | Blue | Working |
|---|---|---|---|
| Hive tips | 20 | 0 | |
| Balls in raised cell | 0 | 6 | |
| Balls in garden | 4 | 4 | |
| Parked at the end | 5 | 10 | |
| **Total** | **29** | **20** | |

## 10. A full match

| When | What happens |
|---|---|
| auto 0:28 | red robot 1 leaves the wall |
| auto 0:28 | red robot 2 leaves the wall |
| auto 0:28 | blue robot 1 leaves the wall |
| auto 0:28 | blue robot 2 leaves the wall |
| auto 0:22 | red launches 3 pollen into its hive |
| auto 0:18 | blue launches 3 pollen into its hive |
| auto 0:02 | red robot 1 parks |
| auto 0:02 | blue robot 1 parks |
| teleop 1:55 | red robot 1 drives away |
| teleop 1:55 | blue robot 1 drives away |
| teleop 1:40 | red launches 8 pollen into its hive |
| teleop 1:25 | blue launches 7 pollen into its hive |
| teleop 1:15 | red launches 3 nectar into its hive |
| teleop 1:05 | red launches 3 pollen into its hive |
| teleop 0:55 | blue puts 1 nectar in the blue wall flower |
| teleop 0:50 | red puts 1 nectar in the red wall flower |
| teleop 0:45 | red puts 1 pollen in the red wall flower |
| teleop 0:30 | red puts 1 nectar in the blue wall flower |
| teleop 0:20 | blue puts 1 nectar in the red wall flower |
| teleop 0:12 | blue launches 1 pollen into its hive |
| teleop 0:08 | red launches 2 pollen into its hive |
| teleop 0:04 | red robot 1 parks |
| teleop 0:04 | red robot 2 parks |
| teleop 0:03 | blue robot 2 parks |
| teleop 0:01 | blue puts 1 nectar in the blue wall flower |

| Points | Red | Blue | Working |
|---|---|---|---|
| Left the wall | 6 | 6 | 2 robots × 3 each |
| Parked after auto | 5 | 5 | |
| Hive tips | 60 | 40 | Red 3: at 3 + 3, at 8 pollen, and at 3 + 3 again. Blue 2: at 3 + 3, and on its 8th pollen with 12 seconds left |
| Balls in raised cell | 4 | 0 | Red's last 2 pollen × 2 |
| Balls in owned flowers | 0 | 24 | Red wall: 3 pollen + nectar + pollen + nectar = 6, blue on top. Blue wall: 3 pollen + 3 nectar = 6, blue on top. 12 × 2 |
| Bottom nectar | 5 | 5 | Red in the red wall flower, blue in the blue wall flower |
| Balls in garden | 4 | 4 | |
| Parked at the end | 10 | 5 | |
| **Total** | **94** | **89** | |
