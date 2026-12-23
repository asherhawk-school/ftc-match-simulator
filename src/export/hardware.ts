import type { Limits } from '../auto/follower';
import { limitsOf } from '../auto/plan';
import type { Calibration } from '../drive/calibrate';
import { stillPlaceholders, type RobotProfile } from '../robot/profile';
import { num, plain, quote, short } from './javaText';
import type { ExportSettings } from './settings';

const DIRECTION = { up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', forward: 'FORWARD', backward: 'BACKWARD' } as const;
const reversed = (on: boolean) => (on ? 'REVERSE' : 'FORWARD');
const LIMIT_NAMES: readonly (keyof Limits)[] = ['topSpeed', 'strafeSpeed', 'turnSpeed', 'response', 'speedUp', 'slowDown', 'startForward', 'startStrafe', 'startTurn'];

/**
 * How fast the flywheel has to turn. A single wheel rolls the ball along a fixed
 * hood, so the ball leaves at about half the speed of the wheel's surface. This
 * leaves out slipping, so real shots come out slower.
 */
export const flywheelTurnsPerSecond = (launchSpeed: number, diameter: number): number => (2 * launchSpeed) / (Math.PI * diameter);

export function robotHardware(profile: RobotProfile, calibration: Calibration, s: ExportSettings): string {
  const { values } = profile;
  const limits = limitsOf(values, calibration);
  const guesses = stillPlaceholders(profile).map((f) => f.label.toLowerCase());
  const working = s.mechanisms === 'working';
  const turns = flywheelTurnsPerSecond(values.launchSpeed, s.flywheelDiameter);
  const push = Math.min(0.25, values.launchTime / 2);
  const warning = guesses.length ? `
 *
 * NOT MEASURED YET: ${plain(guesses.join(', '))}.
 * Those are the simulator's placeholders. Measure your robot, enter the numbers
 * on the Robot screen and export again before you trust any path.` : '';
  return `package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;
import com.qualcomm.hardware.rev.RevHubOrientationOnRobot;
import com.qualcomm.robotcore.hardware.DcMotor;
import com.qualcomm.robotcore.hardware.DcMotorEx;
import com.qualcomm.robotcore.hardware.DcMotorSimple;
import com.qualcomm.robotcore.hardware.HardwareMap;
import com.qualcomm.robotcore.hardware.IMU;
${working ? 'import com.qualcomm.robotcore.hardware.Servo;\n' : ''}import com.qualcomm.robotcore.hardware.VoltageSensor;
${working ? 'import com.qualcomm.robotcore.util.ElapsedTime;\n' : ''}
import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;

/**
 * Everything on the robot. Made by the match simulator from your settings.${warning}
 */
public class RobotHardware {
    // ---- drive wheels: front left, back left, front right, back right
    private static final String[] WHEEL_NAMES = {${[s.frontLeft, s.backLeft, s.frontRight, s.backRight].map((n) => quote(n.trim())).join(', ')}};
    private static final DcMotorSimple.Direction[] WHEEL_DIRECTIONS = {
${[s.reverseFrontLeft, s.reverseBackLeft, s.reverseFrontRight, s.reverseBackRight].map((r) => `        DcMotorSimple.Direction.${reversed(r)},`).join('\n')}
    };
    private static final double WHEEL_DIAMETER = ${num(s.wheelDiameter)};
    private static final double COUNTS_PER_TURN = ${num(s.ticksPerTurn)};
    /** Inches the robot moves sideways for each inch the wheels turn. Drive a measured distance to find it. */
    private static final double STRAFE_SHARE = ${num(s.strafeShare)};

    // ---- gyro in the hub
    private static final String IMU_NAME = ${quote(s.imu.trim())};
    private static final RevHubOrientationOnRobot HUB = new RevHubOrientationOnRobot(
        RevHubOrientationOnRobot.LogoFacingDirection.${DIRECTION[s.logo]}, RevHubOrientationOnRobot.UsbFacingDirection.${DIRECTION[s.usb]});

    // ---- goBILDA Pinpoint, only used by PoseSource.Pinpoint. Inches from the middle of the robot.
    public static final String PINPOINT = ${quote(s.pinpoint.trim())};
    public static final GoBildaPinpointDriver.GoBildaOdometryPods PODS = GoBildaPinpointDriver.GoBildaOdometryPods.${s.pods === 'swingarm' ? 'goBILDA_SWINGARM_POD' : 'goBILDA_4_BAR_POD'};
    public static final double FORWARD_POD_LEFT = ${num(s.forwardPodLeft)};
    public static final double STRAFE_POD_FORWARD = ${num(s.strafePodForward)};
    public static final GoBildaPinpointDriver.EncoderDirection FORWARD_POD_DIRECTION = GoBildaPinpointDriver.EncoderDirection.${s.reverseForwardPod ? 'REVERSED' : 'FORWARD'};
    public static final GoBildaPinpointDriver.EncoderDirection STRAFE_POD_DIRECTION = GoBildaPinpointDriver.EncoderDirection.${s.reverseStrafePod ? 'REVERSED' : 'FORWARD'};
${working ? workingConstants(s, turns, push, values.launchTime) : ''}
    private final DcMotorEx[] wheels = new DcMotorEx[4];
    private final double[] wheelInches = new double[4];
    private final VoltageSensor battery;
    private final IMU imu;
${working ? `    private final DcMotorEx intake;
    private final DcMotorEx launcher;
    private final Servo feeder;
    private final ElapsedTime feedClock = new ElapsedTime();
    private boolean pushing = false;
    private int ballsLeft = 0;
` : ''}
    public RobotHardware(HardwareMap hardwareMap) {
        for (int i = 0; i < 4; i++) {
            wheels[i] = hardwareMap.get(DcMotorEx.class, WHEEL_NAMES[i]);
            wheels[i].setDirection(WHEEL_DIRECTIONS[i]);
            wheels[i].setMode(DcMotor.RunMode.STOP_AND_RESET_ENCODER);
            wheels[i].setMode(DcMotor.RunMode.RUN_WITHOUT_ENCODER);
            wheels[i].setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.${s.atZero === 'brake' ? 'BRAKE' : 'FLOAT'});
        }
        battery = hardwareMap.voltageSensor.iterator().next();
        imu = hardwareMap.tryGet(IMU.class, IMU_NAME);
        if (imu != null) imu.initialize(new IMU.Parameters(HUB));
${working ? `
        intake = hardwareMap.get(DcMotorEx.class, INTAKE);
        intake.setDirection(DcMotorSimple.Direction.${reversed(s.reverseIntake)});
        intake.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.BRAKE);
        launcher = hardwareMap.get(DcMotorEx.class, LAUNCHER);
        launcher.setDirection(DcMotorSimple.Direction.${reversed(s.reverseLauncher)});
        launcher.setMode(DcMotor.RunMode.RUN_USING_ENCODER);
        launcher.setZeroPowerBehavior(DcMotor.ZeroPowerBehavior.FLOAT);
        feeder = hardwareMap.get(Servo.class, FEEDER);
        feeder.setPosition(FEEDER_REST);
` : ''}    }

    /** What the path follower may ask of this robot. From the numbers on the simulator's Robot screen. */
    public static PathFollower.Limits limits() {
        PathFollower.Limits limits = new PathFollower.Limits();
${LIMIT_NAMES.map((n) => `        limits.${n} = ${num(limits[n])};`).join('\n')}
        return limits;
    }

    /** Call once per loop. */
    public void update() {
${working ? '        updateLauncher();' : '        // Work your own mechanisms here, without waiting for anything.'}
    }

    // ---- driving

    /** Front left, back left, front right, back right, from -1 to 1. */
    public void setPowers(double[] powers) {
        for (int i = 0; i < 4; i++) wheels[i].setPower(powers[i]);
    }

    /** Forward, right and clockwise are positive. */
    public void drive(double forward, double strafe, double turn) {
        double[] powers = {forward + strafe + turn, forward - strafe + turn, forward - strafe - turn, forward + strafe - turn};
        double largest = 1;
        for (double power : powers) largest = Math.max(largest, Math.abs(power));
        for (int i = 0; i < 4; i++) powers[i] /= largest;
        setPowers(powers);
    }

    public double getVolts() {
        return battery.getVoltage();
    }

    /** Reads the four wheel encoders. */
    public void readWheels() {
        for (int i = 0; i < 4; i++) wheelInches[i] = wheels[i].getCurrentPosition() / COUNTS_PER_TURN * Math.PI * WHEEL_DIAMETER;
    }

    /** How far one wheel has rolled. */
    public double getWheelInches(int wheel) {
        return wheelInches[wheel];
    }

    public double getForwardInches() {
        return (wheelInches[0] + wheelInches[1] + wheelInches[2] + wheelInches[3]) / 4;
    }

    public double getRightInches() {
        return (wheelInches[0] - wheelInches[1] - wheelInches[2] + wheelInches[3]) / 4 * STRAFE_SHARE;
    }

    /** Which way the hub says it faces, in radians. Counterclockwise is positive. */
    public double getYaw() {
        if (imu == null) throw new IllegalStateException("There is no IMU called " + IMU_NAME + " in the robot configuration.");
        return imu.getRobotYawPitchRollAngles().getYaw(AngleUnit.RADIANS);
    }

${working ? workingMethods() : emptyMethods()}
    /** Turns everything off. */
    public void stop() {
        setPowers(new double[4]);
        setIntake(false);
        stopLaunch();
    }
}
`;
}

function workingConstants(s: ExportSettings, turns: number, push: number, between: number): string {
  return `
    // ---- intake and launcher
    private static final String INTAKE = ${quote(s.intake.trim())};
    private static final String LAUNCHER = ${quote(s.launcher.trim())};
    private static final String FEEDER = ${quote(s.feeder.trim())};
    private static final double INTAKE_POWER = 1;
    /**
     * Turns per second of the flywheel. An ESTIMATE from the launch speed in the simulator and a
     * ${short(s.flywheelDiameter)} inch wheel. Film real shots, and change it until they fly like the simulated ones.
     */
    private static final double FLYWHEEL_TURNS_PER_SECOND = ${short(turns, 1)};
    private static final double FLYWHEEL_COUNTS_PER_TURN = ${num(s.flywheelTicks)};
    /** Balls are only fed when the flywheel is at least this close to its speed. */
    private static final double FAST_ENOUGH = 0.95;
    private static final double FEEDER_REST = ${num(s.feederRest)};
    private static final double FEEDER_PUSH = ${num(s.feederPush)};
    /** Seconds the servo takes to push a ball in, and to come back for the next one. */
    private static final double PUSH_TIME = ${short(push)};
    private static final double RETURN_TIME = ${short(Math.max(0.05, between - push))};
`;
}

const workingMethods = () => `    // ---- intake and launcher

    /** Runs the intake, or stops it. */
    public void setIntake(boolean on) {
        intake.setPower(on ? INTAKE_POWER : 0);
    }

    /** Gets the flywheel up to speed ahead of time. */
    public void spinUp() {
        launcher.setVelocity(FLYWHEEL_TURNS_PER_SECOND * FLYWHEEL_COUNTS_PER_TURN);
    }

    /** Starts launching this many balls. update() does the work. */
    public void startLaunch(int balls) {
        spinUp();
        ballsLeft = balls;
    }

    public boolean isLaunchDone() {
        return ballsLeft == 0 && !pushing;
    }

    public void stopLaunch() {
        ballsLeft = 0;
        pushing = false;
        feeder.setPosition(FEEDER_REST);
        launcher.setPower(0);
    }

    private boolean isFastEnough() {
        return launcher.getVelocity() >= FAST_ENOUGH * FLYWHEEL_TURNS_PER_SECOND * FLYWHEEL_COUNTS_PER_TURN;
    }

    private void updateLauncher() {
        if (pushing && feedClock.seconds() >= PUSH_TIME) {
            feeder.setPosition(FEEDER_REST);
            pushing = false;
            ballsLeft -= 1;
            feedClock.reset();
        } else if (!pushing && ballsLeft > 0 && feedClock.seconds() >= RETURN_TIME && isFastEnough()) {
            feeder.setPosition(FEEDER_PUSH);
            pushing = true;
            feedClock.reset();
        }
    }

${placeMethods()}`;

const emptyMethods = () => `    // ---- your mechanisms. Fill these in. They must not wait: start something here, and finish it in update().

    /** Runs the intake, or stops it. */
    public void setIntake(boolean on) {
        // TODO
    }

    /** Gets the launcher ready ahead of time. */
    public void spinUp() {
        // TODO
    }

    /** Starts launching this many balls. */
    public void startLaunch(int balls) {
        // TODO
    }

    /** Whether the last launch is finished. */
    public boolean isLaunchDone() {
        return true; // TODO
    }

    public void stopLaunch() {
        // TODO
    }

${placeMethods()}`;

const placeMethods = () => `    // ---- flower placer. Fill these in when your robot has one.

    /** Starts putting balls in the flower in front of the robot. ball is "pollen" or "nectar". */
    public void startPlace(String ball, int count) {
        // TODO
    }

    /** Whether the last ball was let go. */
    public boolean isPlaceDone() {
        return true; // TODO
    }
`;
