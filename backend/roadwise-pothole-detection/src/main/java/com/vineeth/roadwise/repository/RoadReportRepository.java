package com.vineeth.roadwise.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

import com.vineeth.roadwise.entity.RoadReport;

public interface RoadReportRepository extends  JpaRepository<RoadReport, Long> {
    List<RoadReport> findAllByOwnerUsernameOrderByCreatedAtDesc(String username);
}
