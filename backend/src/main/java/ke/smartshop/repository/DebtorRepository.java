package ke.smartshop.repository;

import jakarta.persistence.LockModeType;
import ke.smartshop.entity.Debtor;
import ke.smartshop.entity.Tenant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface DebtorRepository extends JpaRepository<Debtor, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM Debtor d WHERE d.id = :id")
    Optional<Debtor> findByIdForUpdate(@Param("id") Long id);

    List<Debtor> findByIsActiveTrueOrderByFullNameAsc();

    @Query("SELECT d FROM Debtor d WHERE LOWER(d.fullName) LIKE LOWER(CONCAT('%', :query, '%')) OR d.phone LIKE CONCAT('%', :query, '%') OR LOWER(COALESCE(d.customerReference, '')) LIKE LOWER(CONCAT('%', :query, '%'))")
    List<Debtor> searchDebtors(@Param("query") String query);

    Optional<Debtor> findByPhone(String phone);

    boolean existsByPhone(String phone);

    // ---- Multi-Tenant Isolated Queries ----
    List<Debtor> findByTenantAndIsActiveTrueOrderByFullNameAsc(Tenant tenant);

    List<Debtor> findByTenantIdAndIsActiveTrueOrderByFullNameAsc(Long tenantId);

    @Query("SELECT d FROM Debtor d WHERE (:tenantId IS NULL OR d.tenant.id = :tenantId OR d.tenant IS NULL) AND d.isActive = true ORDER BY d.fullName ASC")
    List<Debtor> findByTenantOrGlobal(@Param("tenantId") Long tenantId);

    @Query("SELECT d FROM Debtor d WHERE (:tenantId IS NULL OR d.tenant.id = :tenantId OR d.tenant IS NULL) AND d.isActive = true AND (LOWER(d.fullName) LIKE LOWER(CONCAT('%', :query, '%')) OR d.phone LIKE CONCAT('%', :query, '%') OR LOWER(COALESCE(d.customerReference, '')) LIKE LOWER(CONCAT('%', :query, '%'))) ORDER BY d.fullName ASC")
    List<Debtor> searchDebtorsByTenant(@Param("query") String query, @Param("tenantId") Long tenantId);
}
