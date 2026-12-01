package ke.smartshop.repository;

import jakarta.persistence.LockModeType;
import ke.smartshop.entity.Product;
import ke.smartshop.entity.Tenant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface ProductRepository extends JpaRepository<Product, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Product p WHERE p.id = :id")
    Optional<Product> findByIdForUpdate(@Param("id") Long id);

    List<Product> findByNameContainingIgnoreCase(String name);

    List<Product> findByCategoryIgnoreCase(String category);

    /** Products where remaining_quantity <= min_stock_threshold (but > 0) */
    @Query("SELECT p FROM Product p WHERE p.remainingQuantity > 0 AND p.remainingQuantity <= p.minStockThreshold")
    List<Product> findLowStockProducts();

    /** Products completely sold out */
    List<Product> findByRemainingQuantity(Integer qty);

    /** Products with an expiry date set */
    @Query("SELECT p FROM Product p WHERE p.expiryDate IS NOT NULL ORDER BY p.expiryDate ASC")
    List<Product> findAllWithExpiryDate();

    /** Duplicate name detection (similar names) */
    @Query("SELECT p FROM Product p WHERE LOWER(p.name) LIKE LOWER(CONCAT('%', :name, '%'))")
    List<Product> findSimilarByName(@Param("name") String name);

    // ---- Multi-Tenant Isolated Queries ----
    List<Product> findByTenant(Tenant tenant);

    List<Product> findByTenantId(Long tenantId);

    List<Product> findByTenantIdOrderByNameAsc(Long tenantId);

    long countByTenantId(Long tenantId);

    List<Product> findByTenantIdAndRemainingQuantity(Long tenantId, Integer qty);

    @Query("SELECT p FROM Product p WHERE (:tenantId IS NULL OR p.tenant.id = :tenantId) AND p.remainingQuantity > 0 AND p.remainingQuantity <= p.minStockThreshold")
    List<Product> findLowStockProductsByTenant(@Param("tenantId") Long tenantId);

    @Query("SELECT p FROM Product p WHERE (:tenantId IS NULL OR p.tenant.id = :tenantId) AND p.expiryDate IS NOT NULL ORDER BY p.expiryDate ASC")
    List<Product> findAllWithExpiryDateByTenant(@Param("tenantId") Long tenantId);
}
