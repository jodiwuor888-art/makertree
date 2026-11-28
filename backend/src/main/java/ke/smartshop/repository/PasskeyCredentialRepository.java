package ke.smartshop.repository;

import ke.smartshop.entity.PasskeyCredential;
import ke.smartshop.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface PasskeyCredentialRepository extends JpaRepository<PasskeyCredential, Long> {

    Optional<PasskeyCredential> findByCredentialId(String credentialId);

    List<PasskeyCredential> findByUserIdOrderByCreatedAtDesc(Long userId);

    List<PasskeyCredential> findByUser(User user);

    void deleteByCredentialIdAndUser(String credentialId, User user);

    boolean existsByCredentialId(String credentialId);
}
