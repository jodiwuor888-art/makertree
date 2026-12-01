package ke.smartshop.repository;

import ke.smartshop.entity.MfaSecret;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface MfaSecretRepository extends JpaRepository<MfaSecret, Long> {
    Optional<MfaSecret> findByUserId(Long userId);
    Optional<MfaSecret> findByUserIdAndIsEnabledTrue(Long userId);
    void deleteByUserId(Long userId);
}
