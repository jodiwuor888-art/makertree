package ke.smartshop.repository;

import ke.smartshop.entity.DebtPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public interface DebtPaymentRepository extends JpaRepository<DebtPayment, Long> {

    @Query("SELECT p FROM DebtPayment p LEFT JOIN FETCH p.debt LEFT JOIN FETCH p.debtor LEFT JOIN FETCH p.receivedBy WHERE p.debt.id = :debtId ORDER BY p.paymentDate DESC, p.createdAt DESC")
    List<DebtPayment> findByDebtIdOrderByPaymentDateDescCreatedAtDesc(@Param("debtId") Long debtId);

    @Query("SELECT p FROM DebtPayment p LEFT JOIN FETCH p.debt LEFT JOIN FETCH p.debtor LEFT JOIN FETCH p.receivedBy WHERE p.debtor.id = :debtorId ORDER BY p.paymentDate DESC, p.createdAt DESC")
    List<DebtPayment> findByDebtorIdOrderByPaymentDateDescCreatedAtDesc(@Param("debtorId") Long debtorId);

    @Query("SELECT p FROM DebtPayment p LEFT JOIN FETCH p.debt LEFT JOIN FETCH p.debtor LEFT JOIN FETCH p.receivedBy ORDER BY p.createdAt DESC")
    List<DebtPayment> findAllOrderByCreatedAtDesc();

    @Query("SELECT COALESCE(SUM(p.amount), 0) FROM DebtPayment p WHERE p.paymentDate = :today")
    BigDecimal getTodayTotalPayments(@Param("today") LocalDate today);

    @Query("SELECT COALESCE(SUM(p.amount), 0) FROM DebtPayment p WHERE p.debt.id = :debtId")
    BigDecimal getTotalPaymentsForDebt(@Param("debtId") Long debtId);

    List<DebtPayment> findByPaymentDateBetweenOrderByPaymentDateDesc(LocalDate startDate, LocalDate endDate);

    @Query("SELECT p FROM DebtPayment p LEFT JOIN FETCH p.debt LEFT JOIN FETCH p.debtor LEFT JOIN FETCH p.receivedBy WHERE p.settlementReceipt.id = :settlementReceiptId ORDER BY p.id ASC")
    List<DebtPayment> findBySettlementReceiptIdOrderByIdAsc(@Param("settlementReceiptId") Long settlementReceiptId);
}
