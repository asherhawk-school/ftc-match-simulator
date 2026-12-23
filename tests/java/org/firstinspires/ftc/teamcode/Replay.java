package org.firstinspires.ftc.teamcode;

import com.qualcomm.robotcore.eventloop.opmode.LinearOpMode;

import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;

/**
 * Runs an exported auto with what a simulated robot saw, and prints the wheel
 * powers and intake it asks for at every step.
 *
 * The first input line has the steps at which each launch or place was over.
 * Every other line is: x, y, heading, volts.
 */
public class Replay {
    public static final double STEP = 1.0 / 120;
    public static int index = 0;
    static double[][] seen;
    static double[] ends;
    static final StringBuilder out = new StringBuilder();

    public static boolean isOver() {
        return index >= seen.length;
    }

    static double[] now() {
        return seen[Math.min(index, seen.length - 1)];
    }

    private static double[] numbers(String line) {
        String[] parts = line.trim().split(" ");
        double[] all = new double[parts.length];
        for (int k = 0; k < parts.length; k++) all[k] = Double.parseDouble(parts[k]);
        return all;
    }

    public static void main(String[] args) throws Exception {
        List<String> lines = Files.readAllLines(Paths.get(args[1]));
        ends = numbers(lines.get(0));
        seen = new double[lines.size() - 1][];
        for (int i = 0; i < seen.length; i++) seen[i] = numbers(lines.get(i + 1));
        ((LinearOpMode) Class.forName("org.firstinspires.ftc.teamcode." + args[0]).getDeclaredConstructor().newInstance()).runOpMode();
        System.out.print(out);
    }
}
