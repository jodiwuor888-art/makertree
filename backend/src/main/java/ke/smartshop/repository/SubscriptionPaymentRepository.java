package ke.smartshop.repository;

import ke.smartshop.entity.SubscriptionPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

@Repository
public interface SubscriptionPaymentRepository extends JpaRepository<SubscriptionPayment, Long> {

    List<SubscriptionPayment> findByUserIdOrderByPaymentDateDesc(Long userId);

    List<SubscriptionPayment> findBySubscriptionIdOrderByPaymentDateDesc(Long subscriptionId);

    List<SubscriptionPayment> findAllByOrderByPaymentDateDesc();

    Optional<SubscriptionPayment> findByTransactionReference(String transactionReference);

    Optional<SubscriptionPayment> findByReceiptNumber(String receiptNumber);

    @Query("SELECT COALESCE(SUM(p.amount), 0) FROM SubscriptionPayment p WHERE p.status = 'COMPLETED'")
    BigDecimal getTotalRevenueCollected();
}
