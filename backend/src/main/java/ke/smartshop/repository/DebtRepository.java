package ke.smartshop.repository;

import jakarta.persistence.LockModeType;
import ke.smartshop.entity.Debt;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public interface DebtRepository extends JpaRepository<Debt, Long> {

    @Query("SELECT d FROM Debt d LEFT JOIN FETCH d.debtor LEFT JOIN FETCH d.product LEFT JOIN FETCH d.createdBy WHERE d.debtor.id = :debtorId ORDER BY d.createdAt DESC")
    List<Debt> findByDebtorIdOrderByCreatedAtDesc(@Param("debtorId") Long debtorId);

    @Query("SELECT d FROM Debt d WHERE d.debtor.id = :debtorId AND d.remainingBalance > 0 ORDER BY d.debtDate ASC, d.createdAt ASC, d.id ASC")
    List<Debt> findUnpaidByDebtorIdOldestFirst(@Param("debtorId") Long debtorId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT d FROM Debt d WHERE d.debtor.id = :debtorId AND d.remainingBalance > 0 ORDER BY d.debtDate ASC, d.createdAt ASC, d.id ASC")
    List<Debt> findUnpaidByDebtorIdOldestFirstForUpdate(@Param("debtorId") Long debtorId);

    @Query("SELECT d FROM Debt d LEFT JOIN FETCH d.debtor LEFT JOIN FETCH d.product LEFT JOIN FETCH d.createdBy WHERE UPPER(d.status) = UPPER(:status) ORDER BY d.createdAt DESC")
    List<Debt> findByStatusOrderByCreatedAtDesc(@Param("status") String status);

    @Query("SELECT d FROM Debt d LEFT JOIN FETCH d.debtor LEFT JOIN FETCH d.product LEFT JOIN FETCH d.createdBy WHERE UPPER(d.debtType) = UPPER(:debtType) ORDER BY d.createdAt DESC")
    List<Debt> findByDebtTypeOrderByCreatedAtDesc(@Param("debtType") String debtType);

    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Debt d SET d.product = null WHERE d.product.id = :productId")
    void detachProductFromDebts(@Param("productId") Long productId);

    @Query("SELECT d FROM Debt d LEFT JOIN FETCH d.debtor LEFT JOIN FETCH d.product LEFT JOIN FETCH d.createdBy ORDER BY d.createdAt DESC")
    List<Debt> findAllOrderByCreatedAtDesc();

    @Query("SELECT d FROM Debt d LEFT JOIN FETCH d.debtor LEFT JOIN FETCH d.product LEFT JOIN FETCH d.createdBy WHERE d.dueDate IS NOT NULL AND d.dueDate < :today AND d.remainingBalance > 0 ORDER BY d.dueDate ASC")
    List<Debt> findOverdueDebts(@Param("today") LocalDate today);

    @Query("SELECT d FROM Debt d LEFT JOIN FETCH d.debtor LEFT JOIN FETCH d.product LEFT JOIN FETCH d.createdBy WHERE d.dueDate IS NOT NULL AND d.dueDate >= :start AND d.dueDate <= :end AND d.remainingBalance > 0 ORDER BY d.dueDate ASC")
    List<Debt> findUpcomingDebts(@Param("start") LocalDate start, @Param("end") LocalDate end);

    @Query("SELECT COALESCE(SUM(d.remainingBalance), 0) FROM Debt d")
    BigDecimal getTotalOutstandingBalance();

    @Query("SELECT COALESCE(SUM(d.originalAmount), 0) FROM Debt d WHERE d.debtor.id = :debtorId")
    BigDecimal getTotalOwedByDebtor(@Param("debtorId") Long debtorId);

    @Query("SELECT COALESCE(SUM(d.amountPaid), 0) FROM Debt d WHERE d.debtor.id = :debtorId")
    BigDecimal getTotalPaidByDebtor(@Param("debtorId") Long debtorId);

    @Query("SELECT COALESCE(SUM(d.remainingBalance), 0) FROM Debt d WHERE d.debtor.id = :debtorId")
    BigDecimal getRemainingBalanceByDebtor(@Param("debtorId") Long debtorId);

    long countByStatus(String status);

    @Query("SELECT COUNT(DISTINCT d.debtor.id) FROM Debt d WHERE d.remainingBalance > 0")
    long countActiveDebtors();
}
