package com.vineeth.roadwise.dto;

import java.util.List;

public class DetectionResult {
    private final boolean detected;
    private final double confidence;
    private final String severity;
    private final int imageWidth;
    private final int imageHeight;
    private final List<DetectionBox> detections;

    public DetectionResult(boolean detected, double confidence, String severity,
            int imageWidth, int imageHeight, List<DetectionBox> detections) {
        this.detected = detected;
        this.confidence = confidence;
        this.severity = severity;
        this.imageWidth = imageWidth;
        this.imageHeight = imageHeight;
        this.detections = List.copyOf(detections);
    }

    public static DetectionResult unavailable() {
        return new DetectionResult(false, 0, "UNAVAILABLE", 0, 0, List.of());
    }

    public boolean detected() { return detected; }
    public double confidence() { return confidence; }
    public String severity() { return severity; }
    public int imageWidth() { return imageWidth; }
    public int imageHeight() { return imageHeight; }
    public List<DetectionBox> detections() { return detections; }
}
