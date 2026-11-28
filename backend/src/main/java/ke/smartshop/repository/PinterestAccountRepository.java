package ke.smartshop.repository;

import ke.smartshop.entity.PinterestAccount;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.Optional;

@Repository
public interface PinterestAccountRepository extends JpaRepository<PinterestAccount, Long> {
    Optional<PinterestAccount> findFirstByIsConnectedTrue();
    Optional<PinterestAccount> findTopByOrderByIdDesc();
}
