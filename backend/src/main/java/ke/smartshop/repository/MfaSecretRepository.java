package ke.smartshop.repository;

import ke.smartshop.entity.MfaSecret;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface MfaSecretRepository extends JpaRepository<MfaSecret, Long> {
    Optional<MfaSecret> findByUserId(Long userId);
    Optional<MfaSecret> findByUserIdAndIsEnabledTrue(Long userId);
    void deleteByUserId(Long userId);
}
