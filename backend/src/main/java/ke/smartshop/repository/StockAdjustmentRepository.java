package ke.smartshop.repository;

import ke.smartshop.entity.StockAdjustment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface StockAdjustmentRepository extends JpaRepository<StockAdjustment, Long> {

    List<StockAdjustment> findByProductId(Long productId);

    @Modifying
    @Query("DELETE FROM StockAdjustment sa WHERE sa.product.id = :productId")
    void deleteByProductId(@Param("productId") Long productId);
}
