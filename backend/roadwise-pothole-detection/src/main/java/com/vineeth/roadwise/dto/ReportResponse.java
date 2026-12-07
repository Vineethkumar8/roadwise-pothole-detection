package com.vineeth.roadwise.dto;

import java.time.Instant;

public class ReportResponse {
    private final Long id;
    private final boolean detected;
    private final double confidence;
    private final String severity;
    private final Double latitude;
    private final Double longitude;
    private final String status;
    private final Instant createdAt;

    public ReportResponse(
            Long id,
            boolean detected,
            double confidence,
            String severity,
            Double latitude,
            Double longitude,
            String status,
            Instant createdAt
    ) {
        this.id = id;
        this.detected = detected;
        this.confidence = confidence;
        this.severity = severity;
        this.latitude = latitude;
        this.longitude = longitude;
        this.status = status;
        this.createdAt = createdAt;
    }

    public Long getId() { return id; }
    public boolean isDetected() { return detected; }
    public double getConfidence() { return confidence; }
    public String getSeverity() { return severity; }
    public Double getLatitude() { return latitude; }
    public Double getLongitude() { return longitude; }
    public String getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
}
