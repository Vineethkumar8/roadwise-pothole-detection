package com.vineeth.roadwise.dto;

public class DetectionResult {
    private final boolean detected;
    private final double confidence;
    private final String severity;

    public DetectionResult(boolean detected, double confidence, String severity) {
        this.detected = detected;
        this.confidence = confidence;
        this.severity = severity;
    }

    public static DetectionResult unavailable() {
        return new DetectionResult(false, 0, "UNAVAILABLE");
    }

    public boolean detected() { return detected; }
    public double confidence() { return confidence; }
    public String severity() { return severity; }
}
