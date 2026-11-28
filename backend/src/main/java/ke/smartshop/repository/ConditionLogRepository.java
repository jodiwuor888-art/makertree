package ke.smartshop.repository;

import ke.smartshop.entity.ConditionLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface ConditionLogRepository extends JpaRepository<ConditionLog, Long> {
    List<ConditionLog> findByProductIdOrderByCreatedAtDesc(Long productId);

    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("DELETE FROM ConditionLog cl WHERE cl.product.id = :productId")
    void deleteByProductId(@org.springframework.data.repository.query.Param("productId") Long productId);
}
