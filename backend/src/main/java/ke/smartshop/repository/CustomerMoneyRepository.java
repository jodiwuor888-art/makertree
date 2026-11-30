package ke.smartshop.repository;

import ke.smartshop.entity.CustomerMoney;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerMoneyRepository extends JpaRepository<CustomerMoney, Long> {

    Optional<CustomerMoney> findByReferenceNumber(String referenceNumber);

    List<CustomerMoney> findAllByOrderByRecordedAtDesc();

    @Query("SELECT cm FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) ORDER BY cm.recordedAt DESC")
    List<CustomerMoney> findByTenantOrderDesc(@Param("tenantId") Long tenantId);

    @Query("SELECT cm FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) AND cm.status = :status ORDER BY cm.recordedAt DESC")
    List<CustomerMoney> findByTenantAndStatus(@Param("tenantId") Long tenantId, @Param("status") CustomerMoney.Status status);

    @Query("SELECT cm FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) " +
           "AND (LOWER(cm.customerName) LIKE LOWER(CONCAT('%', :query, '%')) " +
           "OR LOWER(cm.referenceNumber) LIKE LOWER(CONCAT('%', :query, '%')) " +
           "OR (cm.customerPhone IS NOT NULL AND LOWER(cm.customerPhone) LIKE LOWER(CONCAT('%', :query, '%')))) " +
           "ORDER BY cm.recordedAt DESC")
    List<CustomerMoney> searchRecords(@Param("tenantId") Long tenantId, @Param("query") String query);

    @Query("SELECT COUNT(cm) FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) AND cm.status = 'UNCLAIMED'")
    long countUnclaimed(@Param("tenantId") Long tenantId);

    @Query("SELECT COUNT(cm) FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) AND cm.status = 'PARTIALLY_COLLECTED'")
    long countPartiallyCollected(@Param("tenantId") Long tenantId);

    @Query("SELECT COUNT(cm) FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) AND cm.status = 'COLLECTED'")
    long countCollected(@Param("tenantId") Long tenantId);

    @Query("SELECT COALESCE(SUM(cm.remainingBalance), 0) FROM CustomerMoney cm " +
           "WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) AND cm.status IN ('UNCLAIMED', 'PARTIALLY_COLLECTED')")
    BigDecimal sumTotalMoneyHeld(@Param("tenantId") Long tenantId);

    @Query("SELECT cm FROM CustomerMoney cm WHERE (:tenantId IS NULL OR cm.tenant.id = :tenantId) " +
           "AND (:status IS NULL OR cm.status = :status) " +
           "AND cm.recordedAt >= :start AND cm.recordedAt <= :end " +
           "ORDER BY cm.recordedAt DESC")
    List<CustomerMoney> findByFilters(
            @Param("tenantId") Long tenantId,
            @Param("status") CustomerMoney.Status status,
            @Param("start") LocalDateTime start,
            @Param("end") LocalDateTime end
    );
}
