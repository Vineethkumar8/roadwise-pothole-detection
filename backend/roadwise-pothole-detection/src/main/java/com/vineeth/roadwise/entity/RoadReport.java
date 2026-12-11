package com.vineeth.roadwise.entity;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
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
    @Column(length = 20)
    private String reviewStatus = "SUBMITTED";
    private Instant createdAt;
    private int imageWidth;
    private int imageHeight;
    @Lob
    @Column
    private String detectionsJson;
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_id")
    private AppUser owner;

    protected RoadReport() {}

    public RoadReport(
            String imagePath,
            Double latitude,
            Double longitude,
            boolean detected,
            double confidence,
            String severity,
            String status,
            int imageWidth,
            int imageHeight,
            String detectionsJson,
            AppUser owner
    ) {
        this.imagePath = imagePath;
        this.latitude = latitude;
        this.longitude = longitude;
        this.detected = detected;
        this.confidence = confidence;
        this.severity = severity;
        this.status = status;
        this.createdAt = Instant.now();
        this.imageWidth = imageWidth;
        this.imageHeight = imageHeight;
        this.detectionsJson = detectionsJson;
        this.owner = owner;
    }

    public Long getId() { return id; }
    public String getImagePath() { return imagePath; }
    public Double getLatitude() { return latitude; }
    public Double getLongitude() { return longitude; }
    public boolean isDetected() { return detected; }
    public double getConfidence() { return confidence; }
    public String getSeverity() { return severity; }
    public String getStatus() { return status; }
    public String getReviewStatus() { return reviewStatus == null ? "SUBMITTED" : reviewStatus; }
    public Instant getCreatedAt() { return createdAt; }
    public int getImageWidth() { return imageWidth; }
    public int getImageHeight() { return imageHeight; }
    public String getDetectionsJson() { return detectionsJson; }
    public AppUser getOwner() { return owner; }

    public void setReviewStatus(String reviewStatus) { this.reviewStatus = reviewStatus; }

}
