package ke.smartshop.repository;

import ke.smartshop.entity.Sale;
import ke.smartshop.entity.Tenant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface SaleRepository extends JpaRepository<Sale, Long> {

    Optional<Sale> findByReceiptNo(String receiptNo);

    List<Sale> findByProductId(Long productId);

    @org.springframework.data.jpa.repository.Modifying
    @Query("DELETE FROM Sale s WHERE s.product.id = :productId")
    void deleteByProductId(@Param("productId") Long productId);

    List<Sale> findByIsReversedFalse();

    @Query("SELECT s FROM Sale s WHERE s.createdAt BETWEEN :start AND :end ORDER BY s.createdAt DESC")
    List<Sale> findByDateRange(@Param("start") LocalDateTime start, @Param("end") LocalDateTime end);

    @Query("SELECT s FROM Sale s WHERE s.cashier.id = :cashierId ORDER BY s.createdAt DESC")
    List<Sale> findByCashier(@Param("cashierId") Long cashierId);

    @Query("SELECT COALESCE(SUM(s.totalAmount), 0) FROM Sale s WHERE s.isReversed = false AND s.createdAt >= :startOfDay AND s.createdAt <= :endOfDay")
    java.math.BigDecimal getSalesTotalBetween(@Param("startOfDay") LocalDateTime startOfDay, @Param("endOfDay") LocalDateTime endOfDay);

    default java.math.BigDecimal getTodayTotalSales() {
        java.time.LocalDate today = java.time.LocalDate.now();
        return getSalesTotalBetween(today.atStartOfDay(), today.atTime(java.time.LocalTime.MAX));
    }

    // ---- Multi-Tenant Isolated Queries ----
    List<Sale> findByTenant(Tenant tenant);

    List<Sale> findByTenantIdAndIsReversedFalseOrderByCreatedAtDesc(Long tenantId);

    @Query("SELECT s FROM Sale s WHERE (:tenantId IS NULL OR s.tenant.id = :tenantId OR s.tenant IS NULL) ORDER BY s.createdAt DESC")
    List<Sale> findByTenantOrGlobalOrderByCreatedAtDesc(@Param("tenantId") Long tenantId);

    @Query("SELECT s FROM Sale s WHERE (:tenantId IS NULL OR s.tenant.id = :tenantId) AND s.createdAt BETWEEN :start AND :end ORDER BY s.createdAt DESC")
    List<Sale> findByDateRangeAndTenant(@Param("start") LocalDateTime start, @Param("end") LocalDateTime end, @Param("tenantId") Long tenantId);

    @Query("SELECT COALESCE(SUM(s.totalAmount), 0) FROM Sale s WHERE s.isReversed = false AND (:tenantId IS NULL OR s.tenant.id = :tenantId) AND s.createdAt >= :startOfDay AND s.createdAt <= :endOfDay")
    java.math.BigDecimal getSalesTotalBetweenAndTenant(@Param("startOfDay") LocalDateTime startOfDay, @Param("endOfDay") LocalDateTime endOfDay, @Param("tenantId") Long tenantId);
}
