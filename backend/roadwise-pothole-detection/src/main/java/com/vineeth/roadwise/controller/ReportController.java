package com.vineeth.roadwise.controller;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import com.vineeth.roadwise.dto.ReportResponse;
import com.vineeth.roadwise.dto.HazardLocationResponse;
import com.vineeth.roadwise.dto.CsrfTokenResponse;
import com.vineeth.roadwise.entity.AppUser;
import com.vineeth.roadwise.service.ReportService;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;

@RestController
@RequestMapping("/api/reports")
@Validated
public class ReportController {
    private static final Logger logger = LoggerFactory.getLogger(ReportController.class);
    private final ReportService reportService;

    public ReportController(ReportService reportService) {
        this.reportService = reportService;
    }

    @GetMapping
    public java.util.List<ReportResponse> list(@AuthenticationPrincipal AppUser viewer) {
        return reportService.findAllFor(viewer);
    }

    @GetMapping("/hazards")
    public java.util.List<HazardLocationResponse> hazardLocations() {
        return reportService.findActiveHazardLocations();
    }

    @PatchMapping("/{reportId}/review-status")
    public ReportResponse updateReviewStatus(
            @PathVariable Long reportId,
            @RequestParam String status,
            @AuthenticationPrincipal AppUser viewer
    ) {
        if (!"ADMIN".equals(viewer.getRole())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrator access required");
        }
        return reportService.updateReviewStatus(reportId, status);
    }

    @GetMapping("/{reportId}/image")
    public ResponseEntity<Resource> image(
            @PathVariable Long reportId,
            @AuthenticationPrincipal AppUser viewer
    ) throws IOException {
        Path imagePath = reportService.findImage(reportId, viewer);
        String detectedType = Files.probeContentType(imagePath);
        MediaType contentType = detectedType == null
                ? MediaType.APPLICATION_OCTET_STREAM
                : MediaType.parseMediaType(detectedType);
        return ResponseEntity.ok()
                .contentType(contentType)
                .body(new FileSystemResource(imagePath));
    }

    @GetMapping("/csrf")
    public CsrfTokenResponse csrfToken(CsrfToken csrfToken) {
        return new CsrfTokenResponse(csrfToken.getHeaderName(), csrfToken.getToken());
    }

    @PostMapping(
            path = "/detect",
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    @ResponseStatus(HttpStatus.CREATED)
    public ReportResponse detect(
            @RequestPart("image") MultipartFile image,
            @RequestParam(name = "latitude", required = false)
            @DecimalMin("-90.0") @DecimalMax("90.0") Double latitude,
            @RequestParam(name = "longitude", required = false)
            @DecimalMin("-180.0") @DecimalMax("180.0") Double longitude,
            @AuthenticationPrincipal AppUser reporter
    ) {
        logger.info("Received pothole report upload: filename={}, size={} bytes, contentType={}",
                image.getOriginalFilename(), image.getSize(), image.getContentType());

        if (image.isEmpty() || image.getContentType() == null ||
                !image.getContentType().startsWith("image/")) {
            logger.warn("Rejected pothole report upload: empty file or non-image content type");
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Upload a non-empty image file"
            );
        }

        try {
            ReportResponse report = reportService.create(image, latitude, longitude, reporter);
            logger.info("Pothole report processed: reportId={}, status={}, detected={}",
                    report.getId(), report.getStatus(), report.isDetected());
            return report;
        } catch (Exception e) {
            logger.error("Failed to process pothole report upload", e);
            throw new ResponseStatusException(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    "Could not save the report"
            );
        }
    }
}
