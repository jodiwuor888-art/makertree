package ke.smartshop.repository;

import jakarta.persistence.LockModeType;
import ke.smartshop.entity.DebtSettlementReceipt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface DebtSettlementReceiptRepository extends JpaRepository<DebtSettlementReceipt, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM DebtSettlementReceipt r WHERE r.id = :id")
    Optional<DebtSettlementReceipt> findByIdForUpdate(@Param("id") Long id);

    Optional<DebtSettlementReceipt> findByIdempotencyKey(String idempotencyKey);

    Optional<DebtSettlementReceipt> findByPaymentReference(String paymentReference);

    @Query("SELECT r FROM DebtSettlementReceipt r LEFT JOIN FETCH r.debtor LEFT JOIN FETCH r.receivedBy LEFT JOIN FETCH r.customerMoney WHERE r.debtor.id = :debtorId ORDER BY r.paymentDate DESC, r.createdAt DESC")
    List<DebtSettlementReceipt> findByDebtorIdOrderByCreatedAtDesc(@Param("debtorId") Long debtorId);

    @Query("SELECT r FROM DebtSettlementReceipt r LEFT JOIN FETCH r.debtor LEFT JOIN FETCH r.receivedBy LEFT JOIN FETCH r.customerMoney ORDER BY r.paymentDate DESC, r.createdAt DESC")
    List<DebtSettlementReceipt> findAllOrderByCreatedAtDesc();
}
