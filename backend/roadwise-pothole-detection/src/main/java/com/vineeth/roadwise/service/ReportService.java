package com.vineeth.roadwise.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.vineeth.roadwise.dto.DetectionResult;
import com.vineeth.roadwise.dto.ReportResponse;
import com.vineeth.roadwise.entity.RoadReport;
import com.vineeth.roadwise.repository.RoadReportRepository;

import jakarta.transaction.Transactional;

@Service
public class ReportService {
    private final PotholeDetectionService detector;
    private final RoadReportRepository repository;
    private final Path uploadDirectory;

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
    public ReportResponse create(
            MultipartFile image,
            Double latitude,
            Double longitude
    ) throws IOException {
        Files.createDirectories(uploadDirectory);

        String extension = image.getOriginalFilename() != null && image.getOriginalFilename().toLowerCase().endsWith(".png") ? ".png" : ".jpg";
        String filename = UUID.randomUUID() + extension;
        Path destination = uploadDirectory.resolve(filename).normalize();

        if (!destination.getParent().equals(uploadDirectory)) {
            throw new IOException("Invalid upload path");
        }
        Files.copy(image.getInputStream(), destination, StandardCopyOption.REPLACE_EXISTING);
        DetectionResult result = detector.detect(image);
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
                status
        ));

        return new ReportResponse(
                saved.getId(),
                saved.isDetected(),
                saved.getConfidence(),
                saved.getSeverity(),
                saved.getLatitude(),
                saved.getLongitude(),
                saved.getStatus(),
                saved.getCreatedAt()
        );
    }

    public java.util.List<ReportResponse> findAll() {
        return repository.findAll(org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "createdAt"))
                .stream()
                .map(report -> new ReportResponse(
                        report.getId(),
                        report.isDetected(),
                        report.getConfidence(),
                        report.getSeverity(),
                        report.getLatitude(),
                        report.getLongitude(),
                        report.getStatus(),
                        report.getCreatedAt()
                ))
                .toList();
    }
}
