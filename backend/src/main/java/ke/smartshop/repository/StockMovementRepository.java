package ke.smartshop.repository;

import ke.smartshop.entity.StockMovement;
import ke.smartshop.entity.Tenant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface StockMovementRepository extends JpaRepository<StockMovement, Long> {

    List<StockMovement> findByProductIdOrderByCreatedAtDesc(Long productId);

    List<StockMovement> findByMovementTypeOrderByCreatedAtDesc(StockMovement.MovementType type);

    @Query("SELECT sm FROM StockMovement sm WHERE sm.createdAt BETWEEN :start AND :end ORDER BY sm.createdAt DESC")
    List<StockMovement> findByDateRange(@Param("start") LocalDateTime start, @Param("end") LocalDateTime end);

    @Query("SELECT sm FROM StockMovement sm ORDER BY sm.createdAt DESC")
    List<StockMovement> findAllOrderByCreatedAtDesc();

    @org.springframework.data.jpa.repository.Modifying
    @Query("DELETE FROM StockMovement sm WHERE sm.product.id = :productId")
    void deleteByProductId(@Param("productId") Long productId);

    // ---- Multi-Tenant Isolated Queries ----
    List<StockMovement> findByTenant(Tenant tenant);

    List<StockMovement> findByTenantIdOrderByCreatedAtDesc(Long tenantId);

    @Query("SELECT sm FROM StockMovement sm WHERE (:tenantId IS NULL OR sm.tenant.id = :tenantId) AND sm.createdAt BETWEEN :start AND :end ORDER BY sm.createdAt DESC")
    List<StockMovement> findByDateRangeAndTenant(@Param("start") LocalDateTime start, @Param("end") LocalDateTime end, @Param("tenantId") Long tenantId);
}
