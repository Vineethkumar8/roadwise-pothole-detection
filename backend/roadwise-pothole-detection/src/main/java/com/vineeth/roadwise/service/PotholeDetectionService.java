package com.vineeth.roadwise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.vineeth.roadwise.dto.DetectionResult;
import com.vineeth.roadwise.dto.DetectionBox;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Service
public class PotholeDetectionService {
    private static final Logger logger = LoggerFactory.getLogger(PotholeDetectionService.class);
    private static final double DETECTION_THRESHOLD = 0.5;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final String modelUrl;
    private final String apiKey;

    public PotholeDetectionService(
            @Value("${roadwise.vision.model-url:}") String modelUrl,
            @Value("${roadwise.vision.api-key:}") String apiKey) {
        this.modelUrl = modelUrl;
        this.apiKey = apiKey;
    }

    public DetectionResult detect(byte[] imageBytes, String contentType) {
        if (modelUrl.isBlank()) {
            return DetectionResult.unavailable();
        }
        if (imageBytes == null || imageBytes.length == 0) {
            throw new IllegalArgumentException("An image is required for pothole detection");
        }

        try {
            if (contentType == null || !contentType.startsWith("image/")) {
                throw new IllegalArgumentException("The uploaded file must be an image");
            }

            logger.info("Sending image to pothole model: contentType={}, bytes={}", contentType, imageBytes.length);
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(modelUrl))
                    .timeout(Duration.ofSeconds(30))
                    .header("Content-Type", contentType)
                    .POST(HttpRequest.BodyPublishers.ofByteArray(imageBytes));
            if (!apiKey.isBlank()) {
                request.header("Authorization", "Bearer " + apiKey);
            }

            HttpResponse<String> response = httpClient.send(request.build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new IllegalStateException("Vision model returned HTTP " + response.statusCode()
                        + ": " + response.body());
            }

            JsonNode result = objectMapper.readTree(response.body());
            double confidence = result.path("confidence").asDouble(0);
            boolean detected = result.has("detected")
                    ? result.path("detected").asBoolean()
                    : confidence >= DETECTION_THRESHOLD;
            String severity = result.path("severity").asText(detected ? "LOW" : "NONE");
            java.util.List<DetectionBox> boxes = new java.util.ArrayList<>();
            JsonNode detections = result.path("boxes");
            if (detections.isArray()) {
                for (JsonNode box : detections) {
                    boxes.add(new DetectionBox(
                            box.path("confidence").asDouble(),
                            box.path("xMin").asDouble(),
                            box.path("yMin").asDouble(),
                            box.path("xMax").asDouble(),
                            box.path("yMax").asDouble()
                    ));
                }
            }
            return new DetectionResult(
                    detected,
                    confidence,
                    severity,
                    result.path("imageWidth").asInt(),
                    result.path("imageHeight").asInt(),
                    boxes
            );
        } catch (IOException e) {
            throw new IllegalStateException("Could not read or send the pothole image", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Vision model request was interrupted", e);
        }
    }
}
