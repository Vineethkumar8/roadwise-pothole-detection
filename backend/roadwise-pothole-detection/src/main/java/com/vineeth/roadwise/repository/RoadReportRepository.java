package com.vineeth.roadwise.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.vineeth.roadwise.entity.RoadReport;

public interface RoadReportRepository extends  JpaRepository<RoadReport, Long> {
    
}
