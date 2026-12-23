package org.firstinspires.ftc.teamcode;

import com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;
import com.qualcomm.robotcore.hardware.HardwareMap;

import org.firstinspires.ftc.robotcore.external.navigation.AngleUnit;
import org.firstinspires.ftc.robotcore.external.navigation.DistanceUnit;
import org.firstinspires.ftc.robotcore.external.navigation.Pose2D;

/**
 * Tells the robot where it is on the field. Use one of the two below, or write
 * your own with these methods.
 *
 * Do not use the AprilTags on the hives for this. They move when a hive tips.
 *
 * Inches, with (0, 0) in the middle of the field. From behind the audience, x
 * points right and y points away. Headings are counterclockwise from x.
 */
public interface PoseSource {
    /** Call once, before the match starts, with the robot standing still. */
    void start(double x, double y, double headingDegrees);

    /** Call once per loop. */
    void update();

    double getX();

    double getY();

    /** Radians. */
    double getHeading();

    /** Adds up what the four drive wheels and the hub's gyro say. Wheel slip makes it drift. */
    class WheelEncoders implements PoseSource {
        private final RobotHardware robot;
        private double x;
        private double y;
        private double heading;
        private double startHeading;
        private double startYaw;
        private double lastForward;
        private double lastRight;

        public WheelEncoders(RobotHardware robot) {
            this.robot = robot;
        }

        @Override
        public void start(double x, double y, double headingDegrees) {
            this.x = x;
            this.y = y;
            startHeading = Math.toRadians(headingDegrees);
            heading = startHeading;
            startYaw = robot.getYaw();
            robot.readWheels();
            lastForward = robot.getForwardInches();
            lastRight = robot.getRightInches();
        }

        @Override
        public void update() {
            robot.readWheels();
            double forward = robot.getForwardInches() - lastForward;
            double right = robot.getRightInches() - lastRight;
            lastForward += forward;
            lastRight += right;
            // Never more than half a turn between two loops, so this also works past 180 degrees.
            double turn = startHeading + robot.getYaw() - startYaw - heading;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            double middle = heading + turn / 2;
            x += forward * Math.cos(middle) + right * Math.sin(middle);
            y += forward * Math.sin(middle) - right * Math.cos(middle);
            heading += turn;
        }

        @Override
        public double getX() {
            return x;
        }

        @Override
        public double getY() {
            return y;
        }

        @Override
        public double getHeading() {
            return heading;
        }
    }

    /** A goBILDA Pinpoint with two odometry pods. */
    class Pinpoint implements PoseSource {
        private final GoBildaPinpointDriver pinpoint;

        public Pinpoint(HardwareMap hardwareMap) {
            pinpoint = hardwareMap.get(GoBildaPinpointDriver.class, RobotHardware.PINPOINT);
            pinpoint.setOffsets(RobotHardware.FORWARD_POD_LEFT, RobotHardware.STRAFE_POD_FORWARD, DistanceUnit.INCH);
            pinpoint.setEncoderResolution(RobotHardware.PODS);
            pinpoint.setEncoderDirections(RobotHardware.FORWARD_POD_DIRECTION, RobotHardware.STRAFE_POD_DIRECTION);
        }

        @Override
        public void start(double x, double y, double headingDegrees) {
            pinpoint.resetPosAndIMU();
            pause(300); // It ignores commands while its gyro settles, which takes a quarter of a second.
            pinpoint.setPosition(new Pose2D(DistanceUnit.INCH, x, y, AngleUnit.DEGREES, headingDegrees));
            pause(20);
            pinpoint.update();
        }

        private static void pause(long milliseconds) {
            try {
                Thread.sleep(milliseconds);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }

        @Override
        public void update() {
            pinpoint.update();
        }

        @Override
        public double getX() {
            return pinpoint.getPosX(DistanceUnit.INCH);
        }

        @Override
        public double getY() {
            return pinpoint.getPosY(DistanceUnit.INCH);
        }

        @Override
        public double getHeading() {
            return pinpoint.getHeading(AngleUnit.RADIANS);
        }
    }
}
