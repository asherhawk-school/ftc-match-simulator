package org.firstinspires.ftc.teamcode;

/** Says what the simulated robot believed at each step. */
public interface PoseSource {
    void start(double x, double y, double headingDegrees);

    void update();

    double getX();

    double getY();

    double getHeading();

    class WheelEncoders implements PoseSource {
        private double[] now = Replay.now();

        public WheelEncoders(RobotHardware robot) {}

        @Override
        public void start(double x, double y, double headingDegrees) {}

        @Override
        public void update() {
            now = Replay.now();
        }

        @Override
        public double getX() {
            return now[0];
        }

        @Override
        public double getY() {
            return now[1];
        }

        @Override
        public double getHeading() {
            return now[2];
        }
    }
}
