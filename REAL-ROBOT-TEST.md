# Testing the exported code on your real robot

Do these in order, and stop at any step that fails. Always have someone ready to press stop on the Driver Hub.

## Before you start
1. On the **Robot** screen, replace the placeholder driving numbers with your measurements. `RobotHardware.java` lists any that are still missing.
2. In **Auto**, open **Your robot's hardware** and enter the names from your robot configuration.
3. Save the files and unzip them into `TeamCode/src/main/java/org/firstinspires/ftc/teamcode`. You need version 12.0 of FIRST's robot SDK.

If you wrote your own code in `RobotHardware.java`, copy it somewhere safe first. A new export replaces that file.

## 1. On blocks, wheels off the ground
Run **Wheel check (on blocks)**. Hold X, Y, A and B one at a time.

- [ ] Each button turns the right wheel: X front left, Y front right, A back left, B back right.
- [ ] Each wheel turns the way that drives the robot forward, and its number goes up.

If the wrong wheel turns, swap the names. If a wheel turns backward, change its **Reversed** box. Then export again.

Then run **Drive, intake and shoot**, still on blocks. Keep hands and faces away from the flywheel.

- [ ] The intake pulls inward.
- [ ] The flywheel throws outward, and the servo pushes one ball at a time.
- [ ] Everything stops when you press stop.

## 2. Straight, 24 inches at 30% power
In **Auto**, choose **Add**, then **Test 1 straight**. The path already uses 30% power, so set **Share of the planned power** to 100% for the four test paths.

1. Play it in the simulator to the end.
2. Mark the middle of the robot on the floor, run it, and mark the middle again.
3. Open **Compare with your real robot**, enter what you measured, and press **Compare**.

- [ ] It ends within 3 inches of the simulated spot.

If it does not, use the correction it suggests, save the files again and repeat.

## 3. Turn, strafe, then curve
Do the same with **Test 2 turn**, **Test 3 strafe** and **Test 4 curve**.

- [ ] Turn
- [ ] Strafe
- [ ] Curve

## 4. Your auto, slowly
Set **Share of the planned power** back to 30% and export your auto. At 30% it takes much longer, so it may stop at 30 seconds before it is finished. Everything turns off then.

- [ ] The path is right.
- [ ] The intake and launcher run in the right places.

## 5. Full speed
Raise it to 60%, then to 100%. Check launch accuracy last. The flywheel speed in `RobotHardware.java` is only an estimate, so film some shots and change it until they land.

- [ ] It works at 100%, three times in a row.

## What to write down
Bring back how far off each test was and any number you corrected. If the robot is much slower or faster than the simulated one at 100%, measure the driving numbers again on the Robot screen.
