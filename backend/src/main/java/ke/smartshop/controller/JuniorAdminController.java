package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import ke.smartshop.service.SubscriptionService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

/**
 * JuniorAdminController — Portal for Junior Admin users to view and renew their monthly subscriptions.
 */
@RestController
@RequestMapping("/api/junior-admin")
@PreAuthorize("hasAnyRole('JUNIOR_ADMIN', 'ADMIN')")
public class JuniorAdminController {

    private final UserRepository userRepository;
    private final AdminSubscriptionRepository subscriptionRepository;
    private final SubscriptionPaymentRepository paymentRepository;
    private final SubscriptionService subscriptionService;

    public JuniorAdminController(UserRepository userRepository,
                                 AdminSubscriptionRepository subscriptionRepository,
                                 SubscriptionPaymentRepository paymentRepository,
                                 SubscriptionService subscriptionService) {
        this.userRepository = userRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.paymentRepository = paymentRepository;
        this.subscriptionService = subscriptionService;
    }

    /**
     * GET /api/junior-admin/subscription — Get logged-in user's subscription status & payment history.
     */
    @GetMapping("/subscription")
    public ResponseEntity<?> getMySubscription(Authentication auth) {
        if (auth == null || auth.getName() == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }

        User user = userRepository.findByUsernameIgnoreCase(auth.getName())
                .orElseThrow(() -> new RuntimeException("User not found"));

        AdminSubscription sub = subscriptionRepository.findByUserId(user.getId()).orElse(null);
        if (sub == null && user.getTenant() != null) {
            sub = subscriptionRepository.findByTenantId(user.getTenant().getId()).orElse(null);
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("username", user.getUsername());
        res.put("fullName", user.getFullName());
        res.put("email", user.getEmail());
        res.put("role", user.getRole());

        if (sub != null) {
            sub = subscriptionService.refreshSubscriptionStatus(sub);
            res.put("hasSubscription", true);
            res.put("subscriptionId", sub.getId());
            res.put("status", sub.getStatus().name());
            res.put("planName", sub.getPlan() != null ? sub.getPlan().getName() : "Custom");
            res.put("monthlyFeeKSh", sub.getTotalCalculatedMonthlyFee());
            res.put("baseFeeKSh", sub.getMonthlyFee());
            res.put("extraSeats", sub.getExtraAdminSeats());
            res.put("seatPriceKSh", sub.getSeatPriceKes());
            res.put("maxAdminSeats", sub.getMaxAllowedAdminSeats());
            res.put("startDate", sub.getStartDate() != null ? sub.getStartDate().toString() : null);
            res.put("expiryDate", sub.getExpiryDate() != null ? sub.getExpiryDate().toString() : null);
            res.put("nextBillingDate", sub.getNextBillingDate() != null ? sub.getNextBillingDate().toString() : null);
            res.put("isAccessAllowed", sub.isAccessAllowed());

            // Days remaining calculation
            if (sub.getExpiryDate() != null) {
                long days = ChronoUnit.DAYS.between(LocalDate.now(), sub.getExpiryDate());
                res.put("daysRemaining", Math.max(0, days));
                res.put("isExpired", LocalDate.now().isAfter(sub.getExpiryDate()));
            } else {
                res.put("daysRemaining", 0);
                res.put("isExpired", true);
            }

            // Payment receipts history
            List<SubscriptionPayment> payments = paymentRepository.findBySubscriptionIdOrderByPaymentDateDesc(sub.getId());
            List<Map<String, Object>> receipts = payments.stream().map(p -> {
                Map<String, Object> r = new LinkedHashMap<>();
                r.put("receiptNumber", p.getReceiptNumber());
                r.put("amountKSh", p.getAmount());
                r.put("transactionReference", p.getTransactionReference());
                r.put("paymentMethod", p.getPaymentMethod().name());
                r.put("status", p.getStatus().name());
                r.put("paymentDate", p.getPaymentDate() != null ? p.getPaymentDate().toString() : null);
                return r;
            }).collect(Collectors.toList());
            res.put("paymentReceipts", receipts);

        } else {
            res.put("hasSubscription", false);
            res.put("status", "EXEMPT_OR_OWNER");
            res.put("isAccessAllowed", true);
            res.put("monthlyFeeKSh", 0);
            res.put("daysRemaining", 9999);
        }

        return ResponseEntity.ok(res);
    }
}
