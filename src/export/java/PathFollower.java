package org.firstinspires.ftc.teamcode;

/**
 * Path following. The simulator runs this same math, so the robot drives the
 * way it did there. No extra library is needed.
 *
 * Inches, seconds and radians. (0, 0) is the middle of the field. From behind
 * the audience, x points right and y points away. Headings are counterclockwise
 * from x.
 */
public class PathFollower {
    /** What the robot can do. Comes from the numbers on the simulator's Robot screen. */
    public static class Limits {
        /** Inches per second at full power. */
        public double topSpeed;
        public double strafeSpeed;
        /** Radians per second at full power. */
        public double turnSpeed;
        /** Seconds the robot takes to follow a change in power. A third of the time to full speed. */
        public double response;
        /** Most speeding up and slowing down to plan for, in inches per second squared. */
        public double speedUp;
        public double slowDown;
        /** Least power that moves the robot from a standstill, from 0 to 1. */
        public double startForward;
        public double startStrafe;
        public double startTurn;
    }

    /** Points worked out along each curve. */
    private static final int SAMPLES = 40;
    /** Share of the power that plans may use. The rest is for fixing errors. */
    private static final double PLANNED_SHARE = 0.88;
    /** Most sideways push to plan for in curves, in inches per second squared. */
    private static final double CURVE_PUSH = 90;
    /** Speed to fix an error with, for each inch or radian of it. */
    private static final double FIX_POSITION = 4;
    private static final double FIX_HEADING = 5;
    /** The power that overcomes friction fades in up to this speed. */
    private static final double START_FADE = 2;
    private static final double START_FADE_TURN = 0.12;
    /** A drive is done when it is this close, or after waiting this long for it. */
    private static final double CLOSE_ENOUGH = 0.75;
    private static final double CLOSE_ENOUGH_HEADING = 0.03;
    private static final double SETTLE_TIME = 0.6;
    /** Volts the speeds were measured at. */
    private static final double FULL_VOLTS = 13.2;

    /** One drive from standing still to standing still, along one or more curves. */
    public static class Drive {
        /** Seconds the plan takes. */
        public double duration = 0;
        private int count = 1;
        private int curves = 0;
        private double[] time = {0};
        private double[] speed = {0};
        private double[] x;
        private double[] y;
        private double[] heading;
        private double[] power = {1};

        public Drive(double x, double y, double headingDegrees) {
            this.x = new double[] {x};
            this.y = new double[] {y};
            this.heading = new double[] {headingDegrees * Math.PI / 180};
        }

        /** Adds a Bezier curve with two control points. power is from 0 to 1. The robot turns the short way. */
        public Drive curveTo(double x1, double y1, double x2, double y2, double x3, double y3, double headingDegrees, double power) {
            int first = count - 1;
            count += SAMPLES;
            curves += 1;
            this.x = java.util.Arrays.copyOf(this.x, count);
            this.y = java.util.Arrays.copyOf(this.y, count);
            this.heading = java.util.Arrays.copyOf(this.heading, count);
            this.power = java.util.Arrays.copyOf(this.power, count);
            double x0 = this.x[first];
            double y0 = this.y[first];
            double startHeading = this.heading[first];
            double turn = shortTurn(headingDegrees * Math.PI / 180 - startHeading);
            double[] along = new double[SAMPLES + 1];
            for (int i = 1; i <= SAMPLES; i++) {
                double u = (double) i / SAMPLES;
                double v = 1 - u;
                this.x[first + i] = v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3;
                this.y[first + i] = v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3;
                this.power[first + i] = power;
                double dx = this.x[first + i] - this.x[first + i - 1];
                double dy = this.y[first + i] - this.y[first + i - 1];
                along[i] = along[i - 1] + Math.sqrt(dx * dx + dy * dy);
            }
            double length = along[SAMPLES];
            for (int i = 1; i <= SAMPLES; i++) {
                double share = length > 0.01 ? along[i] / length : (double) i / SAMPLES;
                this.heading[first + i] = startHeading + turn * share * share * (3 - 2 * share);
            }
            return this;
        }

        /** Adds a straight line. */
        public Drive lineTo(double x3, double y3, double headingDegrees, double power) {
            double x0 = this.x[count - 1];
            double y0 = this.y[count - 1];
            return curveTo(x0 + (x3 - x0) / 3, y0 + (y3 - y0) / 3, x3 + (x0 - x3) / 3, y3 + (y0 - y3) / 3, x3, y3, headingDegrees, power);
        }

        /** Works out how fast to go everywhere. Call once, after the last curve. */
        public Drive plan(Limits limits) {
            // Turning counts as distance too, so one set of rules covers driving, turning and both at once.
            double reach = limits.topSpeed / limits.turnSpeed;
            double[] step = new double[count - 1];
            double[] full = new double[count - 1];
            double[] most = new double[count];
            for (int i = 0; i < count; i++) most[i] = limits.topSpeed;
            for (int i = 0; i < count - 1; i++) {
                double dx = x[i + 1] - x[i];
                double dy = y[i + 1] - y[i];
                double turn = heading[i + 1] - heading[i];
                double distance = Math.sqrt(dx * dx + dy * dy + reach * reach * turn * turn);
                step[i] = distance;
                // Speed in this direction at the power this curve may use.
                double cos = Math.cos(heading[i]);
                double sin = Math.sin(heading[i]);
                double effort = Math.abs(dx * cos + dy * sin) / limits.topSpeed + Math.abs(dx * sin - dy * cos) / limits.strafeSpeed + Math.abs(turn) / limits.turnSpeed;
                full[i] = effort > 1e-9 ? power[i + 1] * distance / effort : limits.topSpeed;
                most[i] = Math.min(most[i], PLANNED_SHARE * full[i]);
                most[i + 1] = Math.min(most[i + 1], PLANNED_SHARE * full[i]);
            }
            // Slow down where the direction changes.
            for (int i = 1; i < count - 1; i++) {
                double a = step[i - 1];
                double b = step[i];
                if (a < 1e-9 || b < 1e-9) continue;
                double dx = (x[i + 1] - x[i]) / b - (x[i] - x[i - 1]) / a;
                double dy = (y[i + 1] - y[i]) / b - (y[i] - y[i - 1]) / a;
                double turn = reach * ((heading[i + 1] - heading[i]) / b - (heading[i] - heading[i - 1]) / a);
                double change = Math.sqrt(dx * dx + dy * dy + turn * turn);
                if (change > 1e-9) most[i] = Math.min(most[i], Math.sqrt(CURVE_PUSH * Math.min(a, b) / change));
            }
            // Speed up from a standstill, then make sure there is always room to slow down again.
            speed = new double[count];
            for (int i = 0; i < count - 1; i++) {
                double v = speed[i];
                double push = Math.max(0, Math.min(limits.speedUp, (full[i] - v) / limits.response));
                speed[i + 1] = Math.min(most[i + 1], Math.sqrt(v * v + 2 * push * step[i]));
            }
            speed[count - 1] = 0;
            for (int i = count - 2; i >= 0; i--) {
                double v = speed[i + 1];
                speed[i] = Math.min(speed[i], Math.sqrt(v * v + 2 * limits.slowDown * step[i]));
            }
            time = new double[count];
            for (int i = 0; i < count - 1; i++) {
                double both = speed[i] + speed[i + 1];
                time[i + 1] = time[i] + (both > 1e-9 ? 2 * step[i] / both : 0);
            }
            duration = time[count - 1];
            return this;
        }

        /** Seconds until the plan reaches the end of a curve. The first curve is number 0. */
        public double timeAtEndOf(int curve) {
            if (curve < 0 || curve >= curves) throw new IllegalArgumentException("There is no curve " + curve);
            return time[(curve + 1) * SAMPLES];
        }
    }

    // Where the robot should be right now.
    public double targetX = 0;
    public double targetY = 0;
    public double targetHeading = 0;
    private double speedX = 0;
    private double speedY = 0;
    private double speedTurn = 0;
    private double pushX = 0;
    private double pushY = 0;
    private double pushTurn = 0;
    /** Front left, back left, front right, back right. */
    public final double[] powers = {0, 0, 0, 0};
    private final Limits limits;
    private final double mostPower;

    /** No wheel gets more than mostPower, from 0 to 1, however far off the robot is. */
    public PathFollower(Limits limits, double mostPower) {
        this.limits = limits;
        this.mostPower = mostPower;
    }

    /** Where the plan is, time seconds after it started. */
    public void aim(Drive drive, double time) {
        int last = drive.count - 1;
        int i = 0;
        while (i < last - 1 && drive.time[i + 1] <= time) i++;
        double start = drive.time[i];
        double span = drive.time[i + 1] - start;
        if (time >= drive.duration || span <= 0) {
            targetX = drive.x[last];
            targetY = drive.y[last];
            targetHeading = drive.heading[last];
            speedX = 0;
            speedY = 0;
            speedTurn = 0;
            pushX = 0;
            pushY = 0;
            pushTurn = 0;
            return;
        }
        double v0 = drive.speed[i];
        double v1 = drive.speed[i + 1];
        double step = (v0 + v1) / 2 * span;
        double push = (v1 - v0) / span;
        double t = Math.max(0, time - start);
        double share = (v0 * t + push * t * t / 2) / step;
        double speed = v0 + push * t;
        double dx = drive.x[i + 1] - drive.x[i];
        double dy = drive.y[i + 1] - drive.y[i];
        double turn = drive.heading[i + 1] - drive.heading[i];
        targetX = drive.x[i] + dx * share;
        targetY = drive.y[i] + dy * share;
        targetHeading = drive.heading[i] + turn * share;
        speedX = dx / step * speed;
        speedY = dy / step * speed;
        speedTurn = turn / step * speed;
        pushX = dx / step * push;
        pushY = dy / step * push;
        pushTurn = turn / step * push;
    }

    /** Sets powers from where the robot is. Keep calling it after the drive ends to hold still. */
    public void update(Drive drive, double time, double x, double y, double heading, double volts) {
        aim(drive, time);
        // The planned speed, plus some to fix the error, plus some to change speed.
        double wantX = speedX + FIX_POSITION * (targetX - x);
        double wantY = speedY + FIX_POSITION * (targetY - y);
        double wantTurn = speedTurn + FIX_HEADING * shortTurn(targetHeading - heading);
        double cos = Math.cos(heading);
        double sin = Math.sin(heading);
        double forward = wantX * cos + wantY * sin;
        double strafe = wantX * sin - wantY * cos;
        double pushForward = limits.response * (pushX * cos + pushY * sin);
        double pushStrafe = limits.response * (pushX * sin - pushY * cos);
        // Forward, right and clockwise are positive from here on.
        double f = toPower(forward, pushForward, limits.topSpeed, limits.startForward, START_FADE);
        double s = toPower(strafe, pushStrafe, limits.strafeSpeed, limits.startStrafe, START_FADE);
        double t = toPower(-wantTurn, -limits.response * pushTurn, limits.turnSpeed, limits.startTurn, START_FADE_TURN);
        double boost = FULL_VOLTS / Math.max(9, volts);
        double fl = (f + s + t) * boost;
        double bl = (f - s + t) * boost;
        double fr = (f - s - t) * boost;
        double br = (f + s - t) * boost;
        double largest = Math.max(mostPower, Math.max(Math.max(Math.abs(fl), Math.abs(bl)), Math.max(Math.abs(fr), Math.abs(br))));
        double scale = mostPower / largest;
        powers[0] = fl * scale;
        powers[1] = bl * scale;
        powers[2] = fr * scale;
        powers[3] = br * scale;
    }

    /** Whether the robot arrived, or has waited long enough. */
    public boolean isDone(Drive drive, double time, double x, double y, double heading) {
        if (time < drive.duration) return false;
        if (time > drive.duration + SETTLE_TIME) return true;
        int last = drive.count - 1;
        double dx = drive.x[last] - x;
        double dy = drive.y[last] - y;
        double turn = shortTurn(drive.heading[last] - heading);
        return Math.sqrt(dx * dx + dy * dy) < CLOSE_ENOUGH && Math.abs(turn) < CLOSE_ENOUGH_HEADING;
    }

    /** The power for a speed: enough to overcome friction, to hold the speed, and to change it. */
    private static double toPower(double speed, double change, double top, double start, double fade) {
        double friction = start * Math.max(-1, Math.min(1, speed / fade));
        return friction + ((1 - start) * speed + change) / top;
    }

    /** The same turn, but never more than half way around. */
    private static double shortTurn(double angle) {
        return Math.atan2(Math.sin(angle), Math.cos(angle));
    }
}
