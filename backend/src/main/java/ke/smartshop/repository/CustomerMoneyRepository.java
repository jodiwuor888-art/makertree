package ke.smartshop.repository;

import jakarta.persistence.LockModeType;
import ke.smartshop.entity.CustomerMoney;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface CustomerMoneyRepository extends JpaRepository<CustomerMoney, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT cm FROM CustomerMoney cm WHERE cm.id = :id")
    Optional<CustomerMoney> findByIdForUpdate(@Param("id") Long id);

    boolean existsByReferenceNumber(String referenceNumber);

    Optional<CustomerMoney> findByReferenceNumber(String referenceNumber);

    List<CustomerMoney> findAllByOrderByRecordedAtDesc();

    List<CustomerMoney> findByTenantIdOrderByRecordedAtDesc(Long tenantId);

    List<CustomerMoney> findByStatusOrderByRecordedAtDesc(CustomerMoney.Status status);

    List<CustomerMoney> findByTenantIdAndStatusOrderByRecordedAtDesc(Long tenantId, CustomerMoney.Status status);

    List<CustomerMoney> findByRecordedAtBetweenOrderByRecordedAtDesc(LocalDateTime start, LocalDateTime end);

    List<CustomerMoney> findByTenantIdAndRecordedAtBetweenOrderByRecordedAtDesc(Long tenantId, LocalDateTime start, LocalDateTime end);

    @Query("SELECT COUNT(cm) FROM CustomerMoney cm WHERE cm.status = :status")
    long countAllByStatus(@Param("status") CustomerMoney.Status status);

    @Query("SELECT COUNT(cm) FROM CustomerMoney cm WHERE cm.tenant.id = :tenantId AND cm.status = :status")
    long countTenantByStatus(@Param("tenantId") Long tenantId, @Param("status") CustomerMoney.Status status);

    @Query("SELECT COALESCE(SUM(cm.remainingBalance), 0) FROM CustomerMoney cm WHERE cm.status IN ('UNCLAIMED', 'PARTIALLY_COLLECTED')")
    BigDecimal sumAllMoneyHeld();

    @Query("SELECT COALESCE(SUM(cm.remainingBalance), 0) FROM CustomerMoney cm WHERE cm.tenant.id = :tenantId AND cm.status IN ('UNCLAIMED', 'PARTIALLY_COLLECTED')")
    BigDecimal sumTenantMoneyHeld(@Param("tenantId") Long tenantId);

    List<CustomerMoney> findByDebtorIdOrderByRecordedAtDesc(Long debtorId);

    @Query("SELECT COALESCE(SUM(cm.remainingBalance), 0) FROM CustomerMoney cm WHERE cm.debtor.id = :debtorId AND cm.status IN ('UNCLAIMED', 'PARTIALLY_COLLECTED')")
    BigDecimal sumHeldByDebtorId(@Param("debtorId") Long debtorId);
}
