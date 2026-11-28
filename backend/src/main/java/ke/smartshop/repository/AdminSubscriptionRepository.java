package ke.smartshop.repository;

import ke.smartshop.entity.AdminSubscription;
import ke.smartshop.entity.Tenant;
import ke.smartshop.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface AdminSubscriptionRepository extends JpaRepository<AdminSubscription, Long> {

    Optional<AdminSubscription> findByUserId(Long userId);

    Optional<AdminSubscription> findByUser(User user);

    Optional<AdminSubscription> findByTenant(Tenant tenant);

    Optional<AdminSubscription> findByTenantId(Long tenantId);

    List<AdminSubscription> findByStatus(AdminSubscription.Status status);

    @Query("SELECT COUNT(s) FROM AdminSubscription s WHERE s.status = 'ACTIVE'")
    long countActiveSubscriptions();

    @Query("SELECT COUNT(s) FROM AdminSubscription s WHERE s.status IN ('EXPIRED', 'SUSPENDED')")
    long countExpiredSubscriptions();

    @Query("SELECT COUNT(s) FROM AdminSubscription s WHERE s.status = 'PENDING_PAYMENT'")
    long countPendingSubscriptions();

    @Query("SELECT COALESCE(SUM(s.monthlyFee + (s.extraAdminSeats * s.seatPriceKes)), 0) FROM AdminSubscription s WHERE s.status = 'ACTIVE'")
    BigDecimal getTotalActiveMonthlyRevenue();

    List<AdminSubscription> findByExpiryDateBefore(LocalDate date);
}
