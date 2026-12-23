package com.qualcomm.robotcore.util;

import org.firstinspires.ftc.teamcode.Replay;

/** Counts recorded steps instead of real time. */
public class ElapsedTime {
    private long start = Replay.index;
    private double time = 0;
    private long counted = Replay.index;

    public void reset() {
        start = Replay.index;
        counted = start;
        time = 0;
    }

    /** Adds up steps one by one, like the simulator does, so rounding is the same. */
    public double seconds() {
        for (; counted < Replay.index; counted++) time += Replay.STEP;
        return time;
    }
}
