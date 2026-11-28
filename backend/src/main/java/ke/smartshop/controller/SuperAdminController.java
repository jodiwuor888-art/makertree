package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import ke.smartshop.service.PaymentService;
import ke.smartshop.service.SubscriptionService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/**
 * SuperAdminController — Administrative subscription management & control panel for System Owner.
 */
@RestController
@RequestMapping("/api/super-admin")
@PreAuthorize("hasRole('ADMIN')")
public class SuperAdminController {

    private final UserRepository userRepository;
    private final AdminSubscriptionRepository subscriptionRepository;
    private final SubscriptionPaymentRepository paymentRepository;
    private final SubscriptionPlanRepository planRepository;
    private final SubscriptionService subscriptionService;
    private final PaymentService paymentService;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogRepository auditLogRepository;

    public SuperAdminController(UserRepository userRepository,
                                AdminSubscriptionRepository subscriptionRepository,
                                SubscriptionPaymentRepository paymentRepository,
                                SubscriptionPlanRepository planRepository,
                                SubscriptionService subscriptionService,
                                PaymentService paymentService,
                                PasswordEncoder passwordEncoder,
                                AuditLogRepository auditLogRepository) {
        this.userRepository = userRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.paymentRepository = paymentRepository;
        this.planRepository = planRepository;
        this.subscriptionService = subscriptionService;
        this.paymentService = paymentService;
        this.passwordEncoder = passwordEncoder;
        this.auditLogRepository = auditLogRepository;
    }

    // =========================================================================
    // 1. DASHBOARD OVERVIEW & REVENUE METRICS
    // =========================================================================

    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> getOverview() {
        Map<String, Object> data = subscriptionService.getSuperAdminMetrics();
        long totalJuniorAdmins = userRepository.countByRole("JUNIOR_ADMIN");
        data.put("totalJuniorAdminsCount", totalJuniorAdmins);
        return ResponseEntity.ok(data);
    }

    // =========================================================================
    // 2. JUNIOR ADMIN MANAGEMENT
    // =========================================================================

    @GetMapping("/junior-admins")
    public ResponseEntity<List<Map<String, Object>>> getJuniorAdmins() {
        List<User> juniorAdmins = userRepository.findByRole("JUNIOR_ADMIN");
        List<Map<String, Object>> list = new ArrayList<>();

        for (User u : juniorAdmins) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", u.getId());
            m.put("username", u.getUsername());
            m.put("fullName", u.getFullName());
            m.put("email", u.getEmail());
            m.put("phoneNumber", u.getPhoneNumber());
            m.put("isActive", u.getIsActive());
            m.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);

            AdminSubscription sub = subscriptionRepository.findByUserId(u.getId()).orElse(null);
            if (sub != null) {
                sub = subscriptionService.refreshSubscriptionStatus(sub);
                m.put("subscriptionId", sub.getId());
                m.put("monthlyFeeKSh", sub.getMonthlyFee());
                m.put("status", sub.getStatus().name());
                m.put("startDate", sub.getStartDate() != null ? sub.getStartDate().toString() : null);
                m.put("expiryDate", sub.getExpiryDate() != null ? sub.getExpiryDate().toString() : null);
                m.put("nextBillingDate", sub.getNextBillingDate() != null ? sub.getNextBillingDate().toString() : null);
                m.put("isAccessAllowed", sub.isAccessAllowed());
                m.put("planName", sub.getPlan() != null ? sub.getPlan().getName() : "Custom Shop Plan");
            } else {
                m.put("status", "NO_SUBSCRIPTION");
                m.put("monthlyFeeKSh", BigDecimal.ZERO);
                m.put("isAccessAllowed", false);
            }

            list.add(m);
        }

        return ResponseEntity.ok(list);
    }

    @PostMapping("/junior-admins")
    public ResponseEntity<?> createJuniorAdmin(@RequestBody Map<String, Object> body, Authentication auth) {
        String username = (String) body.get("username");
        String password = (String) body.get("password");
        String fullName = (String) body.get("fullName");
        String email = (String) body.get("email");
        String phone = (String) body.get("phoneNumber");
        Number feeNum = (Number) body.get("monthlyFee");
        String notes = (String) body.get("notes");

        if (username == null || username.isBlank() || password == null || password.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username and password (min 6 characters) are required."));
        }

        if (userRepository.existsByUsername(username.trim())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username is already registered."));
        }

        BigDecimal monthlyFee = feeNum != null
                ? BigDecimal.valueOf(feeNum.doubleValue())
                : BigDecimal.valueOf(1000.00); // Default KSh 1,000

        User juniorAdmin = User.builder()
                .username(username.trim())
                .passwordHash(passwordEncoder.encode(password))
                .fullName(fullName != null ? fullName.trim() : username.trim())
                .email(email != null && !email.isBlank() ? email.trim() : null)
                .role("JUNIOR_ADMIN")
                .isActive(true)
                .build();
        juniorAdmin.setPhoneNumber(phone != null ? phone.trim() : null);
        juniorAdmin.setInvitedBy(auth != null ? auth.getName() : "SUPER_ADMIN");

        User savedUser = userRepository.save(juniorAdmin);

        // Create subscription record
        AdminSubscription sub = subscriptionService.createJuniorAdminSubscription(savedUser, null, monthlyFee, notes);

        // Audit Log
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("JUNIOR_ADMIN_CREATED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "SUPER_ADMIN");
            audit.setDetails(String.format("Super Admin created Junior Admin '%s' with monthly fee KSh %s",
                    savedUser.getUsername(), monthlyFee));
            auditLogRepository.save(audit);
        } catch (Exception e) {
            // non-fatal
        }

        return ResponseEntity.ok(Map.of(
            "message", "Junior Admin account and monthly subscription created successfully.",
            "userId", savedUser.getId(),
            "username", savedUser.getUsername(),
            "monthlyFeeKSh", monthlyFee,
            "status", sub.getStatus().name()
        ));
    }

    @PutMapping("/junior-admins/{id}/fee")
    public ResponseEntity<?> updateFee(@PathVariable Long id, @RequestBody Map<String, Object> body, Authentication auth) {
        Number feeNum = (Number) body.get("monthlyFee");
        if (feeNum == null || feeNum.doubleValue() < 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Valid monthly fee is required."));
        }

        AdminSubscription sub = subscriptionRepository.findByUserId(id)
                .orElseThrow(() -> new RuntimeException("Subscription not found for user: " + id));

        AdminSubscription updated = subscriptionService.updateMonthlyFee(
                sub.getId(),
                BigDecimal.valueOf(feeNum.doubleValue()),
                auth != null ? auth.getName() : "SUPER_ADMIN"
        );

        return ResponseEntity.ok(Map.of(
            "message", "Monthly subscription fee updated successfully.",
            "monthlyFeeKSh", updated.getMonthlyFee()
        ));
    }

    @PutMapping("/junior-admins/{id}/toggle-status")
    public ResponseEntity<?> toggleStatus(@PathVariable Long id, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        user.setIsActive(!user.getIsActive());
        userRepository.save(user);

        // Also toggle subscription
        subscriptionRepository.findByUserId(id).ifPresent(sub -> {
            subscriptionService.toggleSuspension(sub.getId(), auth != null ? auth.getName() : "SUPER_ADMIN");
        });

        return ResponseEntity.ok(Map.of(
            "id", user.getId(),
            "isActive", user.getIsActive(),
            "message", "User " + user.getUsername() + " status is now " + (user.getIsActive() ? "active" : "suspended")
        ));
    }

    @DeleteMapping("/junior-admins/{id}")
    public ResponseEntity<?> deleteJuniorAdmin(@PathVariable Long id, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        if (!"JUNIOR_ADMIN".equalsIgnoreCase(user.getRole())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Cannot delete non-Junior Admin accounts via this portal."));
        }

        String username = user.getUsername();

        // Remove subscription and payments
        subscriptionRepository.findByUserId(id).ifPresent(sub -> {
            List<SubscriptionPayment> payments = paymentRepository.findBySubscriptionIdOrderByPaymentDateDesc(sub.getId());
            paymentRepository.deleteAll(payments);
            subscriptionRepository.delete(sub);
        });

        userRepository.delete(user);

        // Audit Log
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("JUNIOR_ADMIN_DELETED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "SUPER_ADMIN");
            audit.setDetails("Super Admin deleted Junior Admin account: " + username);
            auditLogRepository.save(audit);
        } catch (Exception e) {}

        return ResponseEntity.ok(Map.of("message", "Junior Admin account '" + username + "' deleted successfully."));
    }

    // =========================================================================
    // 3. PAYMENT CONFIRMATIONS & RECEIPTS
    // =========================================================================

    @PostMapping("/subscriptions/{id}/confirm-payment")
    public ResponseEntity<?> confirmPayment(@PathVariable Long id,
                                            @RequestBody Map<String, Object> body,
                                            Authentication auth) {
        Number amountNum = (Number) body.get("amount");
        String ref = (String) body.get("transactionReference");
        String notes = (String) body.get("notes");

        BigDecimal amount = amountNum != null ? BigDecimal.valueOf(amountNum.doubleValue()) : null;
        String adminUser = auth != null ? auth.getName() : "SUPER_ADMIN";

        SubscriptionPayment payment = paymentService.confirmManualPayment(id, amount, ref, notes, adminUser);

        return ResponseEntity.ok(Map.of(
            "message", "Payment confirmed and subscription activated for 30 days.",
            "receiptNumber", payment.getReceiptNumber(),
            "transactionReference", payment.getTransactionReference(),
            "amountKSh", payment.getAmount(),
            "status", payment.getStatus().name(),
            "subscriptionExpiryDate", payment.getSubscription().getExpiryDate()
        ));
    }

    @PostMapping("/subscriptions/{id}/extend")
    public ResponseEntity<?> extendSubscription(@PathVariable Long id,
                                                @RequestBody Map<String, Object> body,
                                                Authentication auth) {
        Number daysNum = (Number) body.getOrDefault("days", 30);
        String reason = (String) body.getOrDefault("reason", "Super Admin courtesy extension");
        int days = daysNum != null ? daysNum.intValue() : 30;

        String adminUser = auth != null ? auth.getName() : "SUPER_ADMIN";
        AdminSubscription extended = subscriptionService.extendSubscription(id, days, adminUser, reason);

        return ResponseEntity.ok(Map.of(
            "message", "Subscription extended successfully by " + days + " days.",
            "newExpiryDate", extended.getExpiryDate().toString(),
            "status", extended.getStatus().name()
        ));
    }

    @GetMapping("/payments")
    public ResponseEntity<List<Map<String, Object>>> getPayments() {
        List<SubscriptionPayment> payments = paymentRepository.findAllByOrderByPaymentDateDesc();
        List<Map<String, Object>> list = payments.stream().map(p -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", p.getId());
            m.put("receiptNumber", p.getReceiptNumber());
            m.put("transactionReference", p.getTransactionReference());
            m.put("username", p.getUser() != null ? p.getUser().getUsername() : "—");
            m.put("fullName", p.getUser() != null ? p.getUser().getFullName() : "—");
            m.put("amountKSh", p.getAmount());
            m.put("paymentMethod", p.getPaymentMethod().name());
            m.put("status", p.getStatus().name());
            m.put("paymentDate", p.getPaymentDate() != null ? p.getPaymentDate().toString() : null);
            m.put("confirmedBy", p.getConfirmedBy());
            m.put("notes", p.getNotes());
            return m;
        }).collect(Collectors.toList());

        return ResponseEntity.ok(list);
    }
}
