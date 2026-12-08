package com.vineeth.roadwise.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;

public class DetectionBox {
    private final double confidence;
    private final double xMin;
    private final double yMin;
    private final double xMax;
    private final double yMax;

    @JsonCreator
    public DetectionBox(
            @JsonProperty("confidence") double confidence,
            @JsonProperty("xMin") @JsonAlias("xmin") double xMin,
            @JsonProperty("yMin") @JsonAlias("ymin") double yMin,
            @JsonProperty("xMax") @JsonAlias("xmax") double xMax,
            @JsonProperty("yMax") @JsonAlias("ymax") double yMax
    ) {
        this.confidence = confidence;
        this.xMin = xMin;
        this.yMin = yMin;
        this.xMax = xMax;
        this.yMax = yMax;
    }

    public double getConfidence() { return confidence; }
    @JsonProperty("xMin")
    public double getXMin() { return xMin; }
    @JsonProperty("yMin")
    public double getYMin() { return yMin; }
    @JsonProperty("xMax")
    public double getXMax() { return xMax; }
    @JsonProperty("yMax")
    public double getYMax() { return yMax; }
}
