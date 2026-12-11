package com.vineeth.roadwise.dto;

import java.time.Instant;
import java.util.List;

public class ReportResponse {
    private final Long id;
    private final boolean detected;
    private final double confidence;
    private final String severity;
    private final Double latitude;
    private final Double longitude;
    private final String status;
    private final String reviewStatus;
    private final Instant createdAt;
    private final int imageWidth;
    private final int imageHeight;
    private final List<DetectionBox> detections;
    private final String imageUrl;
    private final String reporterUsername;

    public ReportResponse(
            Long id,
            boolean detected,
            double confidence,
            String severity,
            Double latitude,
            Double longitude,
            String status,
            String reviewStatus,
            Instant createdAt,
            int imageWidth,
            int imageHeight,
            List<DetectionBox> detections,
            String reporterUsername
    ) {
        this.id = id;
        this.detected = detected;
        this.confidence = confidence;
        this.severity = severity;
        this.latitude = latitude;
        this.longitude = longitude;
        this.status = status;
        this.reviewStatus = reviewStatus;
        this.createdAt = createdAt;
        this.imageWidth = imageWidth;
        this.imageHeight = imageHeight;
        this.detections = List.copyOf(detections);
        this.imageUrl = "/api/reports/" + id + "/image";
        this.reporterUsername = reporterUsername;
    }

    public Long getId() { return id; }
    public boolean isDetected() { return detected; }
    public double getConfidence() { return confidence; }
    public String getSeverity() { return severity; }
    public Double getLatitude() { return latitude; }
    public Double getLongitude() { return longitude; }
    public String getStatus() { return status; }
    public String getReviewStatus() { return reviewStatus; }
    public Instant getCreatedAt() { return createdAt; }
    public int getImageWidth() { return imageWidth; }
    public int getImageHeight() { return imageHeight; }
    public List<DetectionBox> getDetections() { return detections; }
    public int getDetectionCount() { return detections.size(); }
    public String getImageUrl() { return imageUrl; }
    public String getReporterUsername() { return reporterUsername; }
}
