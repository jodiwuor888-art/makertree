package ke.smartshop.repository;

import ke.smartshop.entity.FashionPurchaseOrder;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface FashionPurchaseOrderRepository extends JpaRepository<FashionPurchaseOrder, Long> {
    Optional<FashionPurchaseOrder> findByOrderNumber(String orderNumber);
    List<FashionPurchaseOrder> findAllByOrderByCreatedAtDesc();
}
