package ke.smartshop.repository;

import ke.smartshop.entity.FashionVariant;
import ke.smartshop.entity.Product;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface FashionVariantRepository extends JpaRepository<FashionVariant, Long> {

    List<FashionVariant> findByProductAndIsActiveTrue(Product product);

    List<FashionVariant> findByProductIdAndIsActiveTrue(Long productId);

    Optional<FashionVariant> findByProductIdAndSizeIgnoreCaseAndColourIgnoreCase(Long productId, String size, String colour);

    Optional<FashionVariant> findBySku(String sku);

    @Query("SELECT v FROM FashionVariant v WHERE v.isActive = true AND v.quantity <= v.minStockAlert ORDER BY v.quantity ASC")
    List<FashionVariant> findLowStockVariants();

    @Query("SELECT v FROM FashionVariant v WHERE v.isActive = true AND v.quantity = 0")
    List<FashionVariant> findOutOfStockVariants();

    @Query("SELECT COUNT(v) FROM FashionVariant v WHERE v.isActive = true")
    long countActiveVariants();

    @Query("SELECT COALESCE(SUM(v.quantity), 0) FROM FashionVariant v WHERE v.isActive = true")
    long sumTotalVariantQuantity();

    @Query("SELECT COALESCE(SUM(v.quantity * v.sellingPrice), 0) FROM FashionVariant v WHERE v.isActive = true")
    java.math.BigDecimal sumTotalVariantStockValue();
}
