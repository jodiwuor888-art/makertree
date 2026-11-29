package ke.smartshop.repository;

import ke.smartshop.entity.SecurityAlert;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SecurityAlertRepository extends JpaRepository<SecurityAlert, Long> {
    List<SecurityAlert> findTop50ByOrderByCreatedAtDesc();
    List<SecurityAlert> findByIsResolvedFalseOrderByCreatedAtDesc();
    long countByIsResolvedFalse();
}
