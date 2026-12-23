package com.qualcomm.robotcore.eventloop.opmode;

import com.qualcomm.robotcore.hardware.HardwareMap;

import org.firstinspires.ftc.teamcode.Replay;

/** Stands in for the real one, so an exported auto can run without a robot. */
public abstract class LinearOpMode {
    public final HardwareMap hardwareMap = new HardwareMap();
    public final Telemetry telemetry = new Telemetry();

    public abstract void runOpMode();

    public void waitForStart() {}

    public void idle() {}

    public boolean opModeIsActive() {
        return !Replay.isOver();
    }

    public static class Telemetry {
        public void addData(String name, String format, Object... values) {
            String.format(format, values);
        }

        public void update() {}
    }
}
