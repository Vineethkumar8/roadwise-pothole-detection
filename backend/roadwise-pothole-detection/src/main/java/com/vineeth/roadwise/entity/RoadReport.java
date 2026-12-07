package com.vineeth.roadwise.entity;

import java.time.Instant;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "road_reports")
public class RoadReport {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String imagePath;
    private Double latitude;
    private Double longitude;
    private boolean detected;
    private double confidence;
    private String severity;
    private String status;
    private Instant createdAt;

    protected RoadReport() {}

    public RoadReport(
            String imagePath,
            Double latitude,
            Double longitude,
            boolean detected,
            double confidence,
            String severity,
            String status
    ) {
        this.imagePath = imagePath;
        this.latitude = latitude;
        this.longitude = longitude;
        this.detected = detected;
        this.confidence = confidence;
        this.severity = severity;
        this.status = status;
        this.createdAt = Instant.now();
    }

    public Long getId() { return id; }
    public String getImagePath() { return imagePath; }
    public Double getLatitude() { return latitude; }
    public Double getLongitude() { return longitude; }
    public boolean isDetected() { return detected; }
    public double getConfidence() { return confidence; }
    public String getSeverity() { return severity; }
    public String getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }

}
