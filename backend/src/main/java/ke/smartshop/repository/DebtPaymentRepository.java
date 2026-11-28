package ke.smartshop.repository;

import ke.smartshop.entity.DebtPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Repository
public interface DebtPaymentRepository extends JpaRepository<DebtPayment, Long> {

    List<DebtPayment> findByDebtIdOrderByPaymentDateDescCreatedAtDesc(Long debtId);

    List<DebtPayment> findByDebtorIdOrderByPaymentDateDescCreatedAtDesc(Long debtorId);

    @Query("SELECT p FROM DebtPayment p ORDER BY p.createdAt DESC")
    List<DebtPayment> findAllOrderByCreatedAtDesc();

    @Query("SELECT COALESCE(SUM(p.amount), 0) FROM DebtPayment p WHERE p.paymentDate = :today")
    BigDecimal getTodayTotalPayments(@Param("today") LocalDate today);

    @Query("SELECT COALESCE(SUM(p.amount), 0) FROM DebtPayment p WHERE p.debt.id = :debtId")
    BigDecimal getTotalPaymentsForDebt(@Param("debtId") Long debtId);

    List<DebtPayment> findByPaymentDateBetweenOrderByPaymentDateDesc(LocalDate startDate, LocalDate endDate);
}
