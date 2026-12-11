package com.vineeth.roadwise.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import com.vineeth.roadwise.dto.DetectionBox;
import com.vineeth.roadwise.dto.DetectionResult;
import com.vineeth.roadwise.dto.ReportResponse;
import com.vineeth.roadwise.dto.HazardLocationResponse;
import com.vineeth.roadwise.entity.AppUser;
import com.vineeth.roadwise.entity.RoadReport;
import com.vineeth.roadwise.repository.RoadReportRepository;

import jakarta.transaction.Transactional;

@Service
public class ReportService {

    private final PotholeDetectionService detector;
    private final RoadReportRepository repository;
    private final Path uploadDirectory;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ReportService(
            PotholeDetectionService detector,
            RoadReportRepository repository,
            @Value("${app.upload-dir:uploads}") String uploadDir
    ) {
        this.detector = detector;
        this.repository = repository;
        this.uploadDirectory = Paths.get(uploadDir).toAbsolutePath().normalize();
    }

    @Transactional
    public ReportResponse create(MultipartFile image, Double latitude, Double longitude, AppUser owner) throws IOException {
        byte[] imageBytes = image.getBytes();
        if (imageBytes.length == 0) {
            throw new IOException("Uploaded image has no data");
        }
        Files.createDirectories(uploadDirectory);

        String extension = switch (image.getContentType() == null ? "" : image.getContentType().toLowerCase()) {
            case "image/png" ->
                ".png";
            case "image/webp" ->
                ".webp";
            case "image/gif" ->
                ".gif";
            default ->
                ".jpg";
        };
        String filename = UUID.randomUUID() + extension;
        Path destination = uploadDirectory.resolve(filename).normalize();

        if (!destination.getParent().equals(uploadDirectory)) {
            throw new IOException("Invalid upload path");
        }
        Files.write(destination, imageBytes);
        DetectionResult result = detector.detect(imageBytes, image.getContentType());
        String status = "UNAVAILABLE".equals(result.severity())
                ? "DETECTION_UNAVAILABLE"
                : result.detected() ? "REPORTED" : "NO_POTHOLE";

        RoadReport saved = repository.save(new RoadReport(
                destination.toString(),
                latitude,
                longitude,
                result.detected(),
                result.confidence(),
                result.severity(),
                status,
                result.imageWidth(),
                result.imageHeight(),
                objectMapper.writeValueAsString(result.detections()),
                owner
        ));

        return toResponse(saved);
    }

    @Transactional
    public java.util.List<ReportResponse> findAllFor(AppUser viewer) {
        java.util.List<RoadReport> ownedReports = "ADMIN".equals(viewer.getRole())
                ? repository.findAll(org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt"))
                : repository.findAllByOwnerUsernameOrderByCreatedAtDesc(viewer.getUsername());
        return ownedReports.stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public List<HazardLocationResponse> findActiveHazardLocations() {
        return repository.findAllByDetectedTrueAndLatitudeIsNotNullAndLongitudeIsNotNullAndReviewStatusNotIn(
                        List.of("RESOLVED"))
                .stream()
                .map(report -> new HazardLocationResponse(report.getId(), report.getLatitude(), report.getLongitude()))
                .toList();
    }

    @Transactional
    public Path findImage(Long reportId, AppUser viewer) {
        RoadReport report = repository.findById(reportId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
        if (!"ADMIN".equals(viewer.getRole())
                && (report.getOwner() == null || !report.getOwner().getId().equals(viewer.getId()))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found");
        }
        Path imagePath = Paths.get(report.getImagePath()).toAbsolutePath().normalize();
        if (!imagePath.startsWith(uploadDirectory) || !Files.isRegularFile(imagePath)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Report image not found");
        }
        return imagePath;
    }

    private ReportResponse toResponse(RoadReport report) {
        try {
            List<DetectionBox> detections = report.getDetectionsJson() == null
                    ? List.of()
                    : objectMapper.readValue(report.getDetectionsJson(), new TypeReference<>() {
                    });
            return new ReportResponse(
                    report.getId(),
                    report.isDetected(),
                    report.getConfidence(),
                    report.getSeverity(),
                    report.getLatitude(),
                    report.getLongitude(),
                    report.getStatus(),
                report.getReviewStatus(),
                    report.getCreatedAt(),
                    report.getImageWidth(),
                    report.getImageHeight(),
                    detections,
                    report.getOwner() == null ? null : report.getOwner().getUsername()
            );
        } catch (IOException e) {
            throw new IllegalStateException("Could not read report detection data", e);
        }
    }

    @Transactional
    public ReportResponse updateReviewStatus(Long reportId, String reviewStatus) {
        if (!List.of("SUBMITTED", "REVIEWED", "RESOLVED").contains(reviewStatus)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid review status");
        }
        RoadReport report = repository.findById(reportId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Report not found"));
        report.setReviewStatus(reviewStatus);
        return toResponse(repository.save(report));
    }
}
