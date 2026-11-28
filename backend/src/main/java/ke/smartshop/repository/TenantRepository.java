package ke.smartshop.repository;

import ke.smartshop.entity.Tenant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TenantRepository extends JpaRepository<Tenant, Long> {

    Optional<Tenant> findByTenantCode(String tenantCode);

    Optional<Tenant> findByTenantCodeIgnoreCase(String tenantCode);

    boolean existsByTenantCode(String tenantCode);

    List<Tenant> findByStatusOrderByCreatedAtDesc(Tenant.Status status);

    List<Tenant> findAllByOrderByCreatedAtDesc();

    long countByStatus(Tenant.Status status);
}
