package ke.smartshop.repository;

import ke.smartshop.entity.LoginActivity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;

public interface LoginActivityRepository extends JpaRepository<LoginActivity, Long> {
    List<LoginActivity> findTop50ByUserIdOrderByCreatedAtDesc(Long userId);
    List<LoginActivity> findTop100ByOrderByCreatedAtDesc();
    long countByUserIdAndActionAndSuccessAndCreatedAtAfter(Long userId, String action, Boolean success, LocalDateTime after);
    long countByActionAndSuccessAndCreatedAtAfter(String action, Boolean success, LocalDateTime after);
}
