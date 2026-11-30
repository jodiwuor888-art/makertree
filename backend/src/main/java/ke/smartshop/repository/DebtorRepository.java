package ke.smartshop.repository;

import ke.smartshop.entity.Debtor;
import ke.smartshop.entity.Tenant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface DebtorRepository extends JpaRepository<Debtor, Long> {

    List<Debtor> findByIsActiveTrueOrderByFullNameAsc();

    @Query("SELECT d FROM Debtor d WHERE LOWER(d.fullName) LIKE LOWER(CONCAT('%', :query, '%')) OR d.phone LIKE CONCAT('%', :query, '%')")
    List<Debtor> searchDebtors(@Param("query") String query);

    Optional<Debtor> findByPhone(String phone);

    boolean existsByPhone(String phone);

    // ---- Multi-Tenant Isolated Queries ----
    List<Debtor> findByTenantAndIsActiveTrueOrderByFullNameAsc(Tenant tenant);

    List<Debtor> findByTenantIdAndIsActiveTrueOrderByFullNameAsc(Long tenantId);

    @Query("SELECT d FROM Debtor d WHERE (:tenantId IS NULL OR d.tenant.id = :tenantId OR d.tenant IS NULL) AND d.isActive = true ORDER BY d.fullName ASC")
    List<Debtor> findByTenantOrGlobal(@Param("tenantId") Long tenantId);

    @Query("SELECT d FROM Debtor d WHERE (:tenantId IS NULL OR d.tenant.id = :tenantId OR d.tenant IS NULL) AND d.isActive = true AND (LOWER(d.fullName) LIKE LOWER(CONCAT('%', :query, '%')) OR d.phone LIKE CONCAT('%', :query, '%')) ORDER BY d.fullName ASC")
    List<Debtor> searchDebtorsByTenant(@Param("query") String query, @Param("tenantId") Long tenantId);
}
