package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.hardware.HardwareMap;

/** Writes down what the auto asks for. */
public class RobotHardware {
    private double[] powers = new double[4];
    private boolean intake = false;
    private int actions = 0;

    public RobotHardware(HardwareMap hardwareMap) {}

    public static PathFollower.Limits limits() {
        return ExportedLimits.limits();
    }

    public double getVolts() {
        return Replay.now()[3];
    }

    public void setPowers(double[] powers) {
        this.powers = powers.clone();
    }

    public void setIntake(boolean on) {
        intake = on;
    }

    public void spinUp() {}

    /** The simulated robot decides when a launch or a place is over. */
    public void startLaunch(int balls) {
        actions += 1;
    }

    public boolean isLaunchDone() {
        return Replay.index >= Replay.ends[actions - 1];
    }

    public void startPlace(String ball, int count) {
        startLaunch(count);
    }

    public boolean isPlaceDone() {
        return isLaunchDone();
    }

    /** Called once per loop, after the powers were set. */
    public void update() {
        Replay.out.append(powers[0]).append(' ').append(powers[1]).append(' ').append(powers[2]).append(' ').append(powers[3]).append(' ').append(intake ? 1 : 0).append('\n');
        Replay.index++;
    }

    public void stop() {
        Replay.index = Replay.seen.length;
    }
}
