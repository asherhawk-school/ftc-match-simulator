import { limitsOf, handles, mostPower, patience, toSteps, type Action, type AutoPlan } from '../auto/plan';
import { plainName } from '../auto/library';
import type { Calibration } from '../drive/calibrate';
import type { RobotProfile } from '../robot/profile';
import { num, plain, quote, short } from './javaText';
import type { ExportSettings } from './settings';

export const autoClassName = (plan: AutoPlan): string => `BioBuzzAuto_${plainName(plan.name)}`;

/** The OpMode for one plan. */
export function autoOpMode(plan: AutoPlan, { values }: RobotProfile, calibration: Calibration, s: ExportSettings): string {
  const steps = toSteps(plan, limitsOf(values, calibration));
  const { points } = plan;
  const drives: string[] = [];
  const work: string[] = [];
  let n = 0;
  for (const step of steps) {
    if (step.kind === 'act') {
      work.push(act(step.action));
      continue;
    }
    n += 1;
    const start = points[step.from]!;
    const curves: string[] = [];
    for (let i = step.from; i < step.to; i++) {
      const to = points[i + 1]!;
      const bend = handles(points[i]!, to);
      const power = `${num(to.power / 100)} * TEST_POWER`;
      curves.push(bend
        ? `            .curveTo(${[...bend[0], ...bend[1], to.x, to.y, to.headingDegrees].map(num).join(', ')}, ${power})`
        : `            .lineTo(${[to.x, to.y, to.headingDegrees].map(num).join(', ')}, ${power})`);
    }
    drives.push(`        Drive drive${n} = new Drive(${num(start.x)}, ${num(start.y)}, ${num(start.headingDegrees)})\n${curves.join('\n')}\n            .plan(limits);`);
    const marks: string[] = [];
    for (let i = step.from + 1; i < step.to; i++) {
      for (const action of points[i]!.actions) if (action.kind === 'intake') marks.push(`intakeAt(drive${n}.timeAtEndOf(${i - step.from - 1}), ${action.on})`);
    }
    work.push(`follow(${[`drive${n}`, ...marks].join(', ')});`);
  }
  const launches = steps.some((step) => step.kind === 'act' && step.action.kind === 'launch');
  const places = steps.some((step) => step.kind === 'act' && step.action.kind === 'place');
  const first = points[0]!;
  const alliance = plan.alliance === 'red' ? 'red' : 'blue';
  return `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.Autonomous;
import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.util.ElapsedTime;

import org.firstinspires.ftc.teamcode.PathFollower.Drive;

/**
 * ${plain(plan.name) || 'Auto'}, for the ${alliance} alliance. Made by the match simulator.
 *
 * Set the robot down with its middle at x ${short(first.x)}, y ${short(first.y)}, facing ${short(first.headingDegrees)} degrees.
 */
@Autonomous(name = ${quote(`${plan.name} (${alliance})`)}, group = "BioBuzz")
public class ${autoClassName(plan)} extends LinearOpMode {
    /**
     * Share of the planned power, from 0 to 1. Keep it low for the first runs, with someone ready
     * to press stop. At 1 the robot drives like the simulated one.
     */
    private static final double TEST_POWER = ${num(s.testPower / 100)};
    /** No wheel ever gets more power than this. */
    private static final double MOST_POWER = Math.min(1, ${num(Number((mostPower(plan) - 0.2).toFixed(4)))} * TEST_POWER + 0.2);
    /** Everything stops after this many seconds, even when the plan is not finished. */
    private static final double TIME_LIMIT = 30;

    private final ElapsedTime matchClock = new ElapsedTime();
    private final ElapsedTime stepClock = new ElapsedTime();
    private RobotHardware robot;
    private PoseSource pose;
    private PathFollower follower;
    /** The last drive, so the robot can hold still at its end. */
    private Drive here = null;

    @Override
    public void runOpMode() {
        PathFollower.Limits limits = RobotHardware.limits();
${drives.join('\n')}${drives.length ? '\n' : ''}
        robot = new RobotHardware(hardwareMap);
        pose = ${s.position === 'pinpoint' ? 'new PoseSource.Pinpoint(hardwareMap)' : 'new PoseSource.WheelEncoders(robot)'};
        follower = new PathFollower(limits, MOST_POWER);
        pose.start(${num(first.x)}, ${num(first.y)}, ${num(first.headingDegrees)});
        telemetry.addData("Ready", "at %.0f%% power", TEST_POWER * 100);
        telemetry.update();
        waitForStart();

        try {
            matchClock.reset();
${launches ? '            robot.spinUp();\n' : ''}            pose.update();
${work.map((line) => `            ${line}`).join('\n')}${work.length ? '\n' : ''}        } finally {
            robot.stop();
        }
        // Compare this with where the robot really is, and with the simulator.
        while (opModeIsActive()) {
            pose.update();
            showPose();
            idle();
        }
    }

    private boolean isRunning() {
        return opModeIsActive() && matchClock.seconds() < TIME_LIMIT;
    }

    /** Drives along a path, turning the intake on or off on the way. */
    private void follow(Drive drive, IntakeChange... changes) {
        here = drive;
        int next = 0;
        stepClock.reset();
        while (isRunning() && !follower.isDone(drive, stepClock.seconds(), pose.getX(), pose.getY(), pose.getHeading())) {
            double time = stepClock.seconds();
            while (next < changes.length && time >= changes[next].time) robot.setIntake(changes[next++].on);
            loop(time);
        }
        while (next < changes.length) robot.setIntake(changes[next++].on);
    }

    private void pause(double seconds) {
        stepClock.reset();
        while (isRunning() && stepClock.seconds() < seconds) loop(Double.MAX_VALUE);
    }
${launches ? `
    /** Goes on after \`patience\` seconds, even when a ball is stuck. */
    private void launch(int balls, double patience) {
        robot.startLaunch(balls);
        stepClock.reset();
        while (isRunning() && !robot.isLaunchDone() && stepClock.seconds() < patience) loop(Double.MAX_VALUE);
    }
` : ''}${places ? `
    private void place(String ball, int count, double patience) {
        robot.startPlace(ball, count);
        stepClock.reset();
        while (isRunning() && !robot.isPlaceDone() && stepClock.seconds() < patience) loop(Double.MAX_VALUE);
    }
` : ''}
    /** Sets the wheels for this moment of the drive, then looks where the robot is. */
    private void loop(double time) {
        if (here != null) {
            follower.update(here, time, pose.getX(), pose.getY(), pose.getHeading(), robot.getVolts());
            robot.setPowers(follower.powers);
        }
        robot.update();
        showPose();
        pose.update();
    }

    private void showPose() {
        telemetry.addData("Robot", "x %.1f  y %.1f  heading %.0f", pose.getX(), pose.getY(), Math.toDegrees(pose.getHeading()));
        telemetry.addData("Plan", "x %.1f  y %.1f  heading %.0f", follower.targetX, follower.targetY, Math.toDegrees(follower.targetHeading));
        telemetry.update();
    }

    private static IntakeChange intakeAt(double time, boolean on) {
        return new IntakeChange(time, on);
    }

    private static class IntakeChange {
        private final double time;
        private final boolean on;

        private IntakeChange(double time, boolean on) {
            this.time = time;
            this.on = on;
        }
    }
}
`;

  function act(action: Action): string {
    const most = num(Number(patience(action, values).toFixed(4)));
    switch (action.kind) {
      case 'intake': return `robot.setIntake(${action.on});`;
      case 'wait': return `pause(${num(action.seconds)});`;
      case 'launch': return `launch(${num(action.count)}, ${most});`;
      case 'place': return `place(${quote(action.ball)}, ${num(action.count)}, ${most});`;
    }
  }
}

/** Driving with a controller, with the same buttons as the simulator. */
export const driveOpMode = ({ values }: RobotProfile): string => `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;

/**
 * Driver control, with the same controls as the simulator.
 *
 * Left stick moves, right stick turns, and a bumper slows down. Hold the left
 * trigger for the intake, or press X to turn it on and off. Hold the right
 * trigger to launch.
 */
@TeleOp(name = "Drive, intake and shoot", group = "BioBuzz")
public class BioBuzzDrive extends LinearOpMode {
    private static final double SLOW = ${num(values.slowSpeed / 100)};

    @Override
    public void runOpMode() {
        RobotHardware robot = new RobotHardware(hardwareMap);
        boolean intakeOn = false;
        boolean wasPressed = false;
        boolean wasLaunching = false;
        waitForStart();
        try {
            while (opModeIsActive()) {
                double scale = gamepad1.left_bumper || gamepad1.right_bumper ? SLOW : 1;
                robot.drive(-gamepad1.left_stick_y * scale, gamepad1.left_stick_x * scale, gamepad1.right_stick_x * scale);

                if (gamepad1.x && !wasPressed) intakeOn = !intakeOn;
                wasPressed = gamepad1.x;
                robot.setIntake(intakeOn || gamepad1.left_trigger > 0.3);

                boolean launching = gamepad1.right_trigger > 0.3;
                if (launching && robot.isLaunchDone()) robot.startLaunch(1);
                if (!launching && wasLaunching) robot.stopLaunch();
                wasLaunching = launching;

                robot.update();
                telemetry.addData("Battery", "%.1f V", robot.getVolts());
                telemetry.addData("Intake", intakeOn ? "on" : "off");
                telemetry.update();
            }
        } finally {
            robot.stop();
        }
    }
}
`;

/** For the first test, with the robot on blocks. */
export const wheelCheck = (): string => `package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;
import com.qualcomm.robotcore.eventloop.opmode.TeleOp;

/**
 * Turns one wheel at a time, slowly. PUT THE ROBOT ON BLOCKS FIRST, with its
 * wheels off the ground.
 *
 * Each button is where its wheel is, seen from above with the front of the robot
 * up: X front left, Y front right, A back left, B back right. Hold one. That
 * wheel should turn the way that drives the robot forward, and its number
 * should go up.
 *
 * The wrong wheel turns: swap the names. It turns backward: change its direction.
 * Do both in the simulator's export settings, so the next export has them too.
 */
@TeleOp(name = "Wheel check (on blocks)", group = "BioBuzz")
public class WheelCheck extends LinearOpMode {
    private static final double POWER = 0.2;
    private static final String[] WHEELS = {"X  front left", "A  back left", "Y  front right", "B  back right"};

    @Override
    public void runOpMode() {
        RobotHardware robot = new RobotHardware(hardwareMap);
        telemetry.addLine("Put the robot on blocks, with its wheels off the ground. Then press start.");
        telemetry.update();
        waitForStart();
        try {
            while (opModeIsActive()) {
                boolean[] held = {gamepad1.x, gamepad1.a, gamepad1.y, gamepad1.b};
                double[] powers = new double[4];
                for (int i = 0; i < 4; i++) powers[i] = held[i] ? POWER : 0;
                robot.setPowers(powers);
                robot.readWheels();
                for (int i = 0; i < 4; i++) telemetry.addData(WHEELS[i], "%.1f in%s", robot.getWheelInches(i), held[i] ? "  turning" : "");
                telemetry.update();
            }
        } finally {
            robot.stop();
        }
    }
}
`;
