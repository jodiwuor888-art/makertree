package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/**
 * SubscriptionService — Handles monthly recurring subscription lifecycle for Junior Admins.
 */
@Service
public class SubscriptionService {

    private static final Logger log = LoggerFactory.getLogger(SubscriptionService.class);

    private final AdminSubscriptionRepository subscriptionRepository;
    private final SubscriptionPlanRepository planRepository;
    private final SubscriptionPaymentRepository paymentRepository;
    private final AuditLogRepository auditLogRepository;

    public SubscriptionService(AdminSubscriptionRepository subscriptionRepository,
                               SubscriptionPlanRepository planRepository,
                               SubscriptionPaymentRepository paymentRepository,
                               AuditLogRepository auditLogRepository) {
        this.subscriptionRepository = subscriptionRepository;
        this.planRepository = planRepository;
        this.paymentRepository = paymentRepository;
        this.auditLogRepository = auditLogRepository;
    }

    /**
     * Create initial subscription for a newly created Junior Admin.
     */
    @Transactional
    public AdminSubscription createJuniorAdminSubscription(User juniorAdmin,
                                                           Long planId,
                                                           BigDecimal customMonthlyFee,
                                                           String notes) {
        SubscriptionPlan plan = null;
        if (planId != null) {
            plan = planRepository.findById(planId).orElse(null);
        }

        BigDecimal fee = customMonthlyFee;
        if (fee == null || fee.compareTo(BigDecimal.ZERO) < 0) {
            fee = plan != null ? plan.getMonthlyFee() : BigDecimal.valueOf(1000.00); // Default KSh 1,000/mo
        }

        AdminSubscription sub = new AdminSubscription(juniorAdmin, plan, fee);
        sub.setNotes(notes);
        sub.setStatus(AdminSubscription.Status.PENDING_PAYMENT);

        AdminSubscription saved = subscriptionRepository.save(sub);
        log.info("Created subscription record for Junior Admin '{}' with monthly fee KSh {}", juniorAdmin.getUsername(), fee);
        return saved;
    }

    /**
     * Evaluate & refresh subscription status based on current date.
     */
    @Transactional
    public AdminSubscription refreshSubscriptionStatus(AdminSubscription sub) {
        if (sub.getStatus() == AdminSubscription.Status.SUSPENDED || sub.getStatus() == AdminSubscription.Status.CANCELLED) {
            return sub;
        }

        LocalDate today = LocalDate.now();
        if (sub.getExpiryDate() == null) {
            sub.setStatus(AdminSubscription.Status.PENDING_PAYMENT);
            return subscriptionRepository.save(sub);
        }

        if (today.isBefore(sub.getExpiryDate()) || today.isEqual(sub.getExpiryDate())) {
            sub.setStatus(AdminSubscription.Status.ACTIVE);
        } else {
            int grace = sub.getGracePeriodDays() != null ? sub.getGracePeriodDays() : 3;
            LocalDate graceEnd = sub.getExpiryDate().plusDays(grace);

            if (!today.isAfter(graceEnd)) {
                sub.setStatus(AdminSubscription.Status.GRACE_PERIOD);
            } else {
                sub.setStatus(AdminSubscription.Status.EXPIRED);
            }
        }

        return subscriptionRepository.save(sub);
    }

    /**
     * Manually extend a subscription by given number of days (Super Admin courtesy).
     */
    @Transactional
    public AdminSubscription extendSubscription(Long subscriptionId, int days, String adminUsername, String reason) {
        AdminSubscription sub = subscriptionRepository.findById(subscriptionId)
                .orElseThrow(() -> new RuntimeException("Subscription not found: " + subscriptionId));

        LocalDate baseDate = (sub.getExpiryDate() != null && sub.getExpiryDate().isAfter(LocalDate.now()))
                ? sub.getExpiryDate()
                : LocalDate.now();

        sub.setExpiryDate(baseDate.plusDays(days));
        sub.setNextBillingDate(sub.getExpiryDate());
        sub.setStatus(AdminSubscription.Status.ACTIVE);

        AdminSubscription saved = subscriptionRepository.save(sub);

        // Audit Log
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("SUBSCRIPTION_EXTENDED");
            audit.setPerformedByUsername(adminUsername);
            audit.setDetails(String.format("Super Admin '%s' extended subscription #%d for %d days. New expiry: %s. Reason: %s",
                    adminUsername, subscriptionId, days, saved.getExpiryDate(), reason));
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to audit subscription extension: {}", e.getMessage());
        }

        return saved;
    }

    /**
     * Update monthly subscription fee for a Junior Admin.
     */
    @Transactional
    public AdminSubscription updateMonthlyFee(Long subscriptionId, BigDecimal newFee, String adminUsername) {
        if (newFee == null || newFee.compareTo(BigDecimal.ZERO) < 0) {
            throw new RuntimeException("Monthly fee cannot be negative.");
        }

        AdminSubscription sub = subscriptionRepository.findById(subscriptionId)
                .orElseThrow(() -> new RuntimeException("Subscription not found: " + subscriptionId));

        BigDecimal oldFee = sub.getMonthlyFee();
        sub.setMonthlyFee(newFee);
        AdminSubscription saved = subscriptionRepository.save(sub);

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("SUBSCRIPTION_FEE_UPDATED");
            audit.setPerformedByUsername(adminUsername);
            audit.setDetails(String.format("Updated monthly fee for '%s' from KSh %s to KSh %s",
                    sub.getUser().getUsername(), oldFee, newFee));
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to audit fee update: {}", e.getMessage());
        }

        return saved;
    }

    /**
     * Toggle subscription status between ACTIVE and SUSPENDED.
     */
    @Transactional
    public AdminSubscription toggleSuspension(Long subscriptionId, String adminUsername) {
        AdminSubscription sub = subscriptionRepository.findById(subscriptionId)
                .orElseThrow(() -> new RuntimeException("Subscription not found: " + subscriptionId));

        if (sub.getStatus() == AdminSubscription.Status.SUSPENDED) {
            // Restore
            refreshSubscriptionStatus(sub);
        } else {
            sub.setStatus(AdminSubscription.Status.SUSPENDED);
            subscriptionRepository.save(sub);
        }

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("SUBSCRIPTION_STATUS_CHANGED");
            audit.setPerformedByUsername(adminUsername);
            audit.setDetails(String.format("Super Admin '%s' set subscription #%d status to %s",
                    adminUsername, subscriptionId, sub.getStatus()));
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to audit subscription suspension: {}", e.getMessage());
        }

        return sub;
    }

    /**
     * Super Admin Overview Metrics.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> getSuperAdminMetrics() {
        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("totalMonthlyRevenueKSh", subscriptionRepository.getTotalActiveMonthlyRevenue());
        metrics.put("totalRevenueCollectedKSh", paymentRepository.getTotalRevenueCollected());
        metrics.put("activeSubscriptionsCount", subscriptionRepository.countActiveSubscriptions());
        metrics.put("expiredSubscriptionsCount", subscriptionRepository.countExpiredSubscriptions());
        metrics.put("pendingSubscriptionsCount", subscriptionRepository.countPendingSubscriptions());
        return metrics;
    }
}
