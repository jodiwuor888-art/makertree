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
@PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
public class SuperAdminController {

    private final UserRepository userRepository;
    private final AdminSubscriptionRepository subscriptionRepository;
    private final SubscriptionPaymentRepository paymentRepository;
    private final SubscriptionPlanRepository planRepository;
    private final SubscriptionService subscriptionService;
    private final PaymentService paymentService;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogRepository auditLogRepository;
    private final TenantRepository tenantRepository;
    private final ProductRepository productRepository;
    private final SaleRepository saleRepository;
    private final LoginActivityRepository loginActivityRepository;
    private final ke.smartshop.service.SecurityAlertService securityAlertService;
    private final ke.smartshop.service.TokenBlacklistService tokenBlacklistService;

    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    public SuperAdminController(UserRepository userRepository,
                                AdminSubscriptionRepository subscriptionRepository,
                                SubscriptionPaymentRepository paymentRepository,
                                SubscriptionPlanRepository planRepository,
                                SubscriptionService subscriptionService,
                                PaymentService paymentService,
                                PasswordEncoder passwordEncoder,
                                AuditLogRepository auditLogRepository,
                                TenantRepository tenantRepository,
                                ProductRepository productRepository,
                                SaleRepository saleRepository,
                                LoginActivityRepository loginActivityRepository,
                                ke.smartshop.service.SecurityAlertService securityAlertService,
                                ke.smartshop.service.TokenBlacklistService tokenBlacklistService) {
        this.userRepository = userRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.paymentRepository = paymentRepository;
        this.planRepository = planRepository;
        this.subscriptionService = subscriptionService;
        this.paymentService = paymentService;
        this.passwordEncoder = passwordEncoder;
        this.auditLogRepository = auditLogRepository;
        this.tenantRepository = tenantRepository;
        this.productRepository = productRepository;
        this.saleRepository = saleRepository;
        this.loginActivityRepository = loginActivityRepository;
        this.securityAlertService = securityAlertService;
        this.tokenBlacklistService = tokenBlacklistService;
    }

    // =========================================================================
    // 1. DASHBOARD OVERVIEW & REVENUE METRICS
    // =========================================================================

    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> getOverview() {
        Map<String, Object> data = subscriptionService.getSuperAdminMetrics();
        long totalShops = tenantRepository.count();
        long activeShops = tenantRepository.countByStatus(Tenant.Status.ACTIVE);
        long suspendedShops = tenantRepository.countByStatus(Tenant.Status.SUSPENDED);
        long totalShopOwners = userRepository.countByRole("ADMIN");
        long totalJuniorAdmins = userRepository.countByRole("JUNIOR_ADMIN");
        long totalProducts = productRepository.count();
        long totalSalesCount = saleRepository.count();
        long securityEventsCount = auditLogRepository.count();

        data.put("totalShopsCount", totalShops);
        data.put("activeShopsCount", activeShops);
        data.put("suspendedShopsCount", suspendedShops);
        data.put("totalShopOwnersCount", totalShopOwners);
        data.put("totalJuniorAdminsCount", totalJuniorAdmins);
        data.put("totalProductsPlatform", totalProducts);
        data.put("totalSalesPlatform", totalSalesCount);
        data.put("securityEventsCount", securityEventsCount);

        return ResponseEntity.ok(data);
    }

    // =========================================================================
    // 2. SHOP / TENANT MANAGEMENT
    // =========================================================================

    @GetMapping("/shops")
    public ResponseEntity<List<Map<String, Object>>> getShops() {
        List<Tenant> tenants = tenantRepository.findAllByOrderByCreatedAtDesc();
        List<Map<String, Object>> list = new ArrayList<>();

        for (Tenant t : tenants) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("tenantCode", t.getTenantCode());
            m.put("name", t.getName());
            m.put("ownerName", t.getOwnerName());
            m.put("ownerEmail", t.getOwnerEmail());
            m.put("ownerPhone", t.getOwnerPhone());
            m.put("businessType", t.getBusinessType());
            m.put("status", t.getStatus().name());
            m.put("createdAt", t.getCreatedAt() != null ? t.getCreatedAt().toString() : null);

            // Metrics per shop
            m.put("productCount", productRepository.countByTenantId(t.getId()));
            m.put("staffCount", userRepository.countByTenant(t));

            // Subscription info
            AdminSubscription sub = subscriptionRepository.findByTenant(t).orElse(null);
            if (sub != null) {
                sub = subscriptionService.refreshSubscriptionStatus(sub);
                m.put("subscriptionStatus", sub.getStatus().name());
                m.put("monthlyFeeKSh", sub.getTotalCalculatedMonthlyFee());
                m.put("expiryDate", sub.getExpiryDate() != null ? sub.getExpiryDate().toString() : "Not set");
                m.put("planName", sub.getPlan() != null ? sub.getPlan().getName() : "Standard Tier");
                m.put("extraAdminSeats", sub.getExtraAdminSeats());
            } else {
                m.put("subscriptionStatus", "NO_SUBSCRIPTION");
                m.put("monthlyFeeKSh", BigDecimal.ZERO);
                m.put("expiryDate", "None");
                m.put("planName", "None");
                m.put("extraAdminSeats", 0);
            }

            list.add(m);
        }

        return ResponseEntity.ok(list);
    }

    @PutMapping("/shops/{id}/status")
    public ResponseEntity<?> updateShopStatus(@PathVariable Long id,
                                              @RequestBody(required = false) Map<String, String> body,
                                              @RequestParam(value = "status", required = false) String queryStatus,
                                              Authentication auth) {
        Tenant tenant = tenantRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Shop not found with ID: " + id));

        String newStatusStr = queryStatus;
        if ((newStatusStr == null || newStatusStr.isBlank()) && body != null) {
            newStatusStr = body.get("status");
        }

        if (newStatusStr == null || newStatusStr.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Status is required (pass via JSON body or query param)."));
        }

        Tenant.Status newStatus;
        try {
            newStatus = Tenant.Status.valueOf(newStatusStr.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid status value: " + newStatusStr));
        }

        tenant.setStatus(newStatus);
        tenantRepository.save(tenant);

        // Also update all users belonging to this tenant if suspending or activating
        try {
            boolean suspendUsers = (newStatus == Tenant.Status.SUSPENDED);
            List<User> shopUsers = userRepository.findByTenant(tenant);
            for (User u : shopUsers) {
                u.setIsSuspended(suspendUsers);
                userRepository.save(u);
            }
        } catch (Exception ignored) {}

        // Audit Log
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("SHOP_STATUS_CHANGED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "SUPER_ADMIN");
            audit.setDetails(String.format("Super Admin changed status of shop '%s' (%s) to %s",
                    tenant.getName(), tenant.getTenantCode(), newStatus));
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        return ResponseEntity.ok(Map.of(
            "message", "Shop status updated successfully to " + newStatus.name(),
            "status", newStatus.name()
        ));
    }

    @DeleteMapping("/shops/{id}")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> deleteShop(@PathVariable Long id, Authentication auth) {
        Tenant tenant = tenantRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Shop not found with ID: " + id));

        String shopName = tenant.getName();
        String tenantCode = tenant.getTenantCode();

        // 1. Delete associated subscriptions
        try {
            subscriptionRepository.findByTenant(tenant).ifPresent(subscriptionRepository::delete);
        } catch (Exception ignored) {}

        // 2. Clear all foreign key references to this tenant before deleting the tenant row
        try {
            if (entityManager != null) {
                entityManager.createNativeQuery("UPDATE users SET tenant_id = NULL WHERE tenant_id = :id").setParameter("id", id).executeUpdate();
                entityManager.createNativeQuery("UPDATE debtors SET tenant_id = NULL WHERE tenant_id = :id").setParameter("id", id).executeUpdate();
                entityManager.createNativeQuery("UPDATE products SET tenant_id = NULL WHERE tenant_id = :id").setParameter("id", id).executeUpdate();
                entityManager.createNativeQuery("UPDATE sales SET tenant_id = NULL WHERE tenant_id = :id").setParameter("id", id).executeUpdate();
                entityManager.createNativeQuery("UPDATE stock_movements SET tenant_id = NULL WHERE tenant_id = :id").setParameter("id", id).executeUpdate();
                entityManager.createNativeQuery("DELETE FROM admin_subscriptions WHERE tenant_id = :id").setParameter("id", id).executeUpdate();
            }
        } catch (Exception e) {
            // Fallback: detach via JPA repositories
            try {
                List<User> users = userRepository.findByTenant(tenant);
                for (User u : users) { u.setTenant(null); userRepository.save(u); }
            } catch (Exception ignored) {}
            try {
                List<Product> products = productRepository.findByTenant(tenant);
                for (Product p : products) { p.setTenant(null); productRepository.save(p); }
            } catch (Exception ignored) {}
        }

        // 3. Delete the tenant record cleanly
        try {
            if (entityManager != null) {
                entityManager.createNativeQuery("DELETE FROM tenants WHERE id = :id").setParameter("id", id).executeUpdate();
            } else {
                tenantRepository.delete(tenant);
            }
        } catch (Exception e) {
            tenantRepository.delete(tenant);
        }

        // Audit log
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("SHOP_DELETED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "SUPER_ADMIN");
            audit.setDetails(String.format("Super Admin permanently deleted shop '%s' (%s)", shopName, tenantCode));
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        return ResponseEntity.ok(Map.of(
            "message", String.format("Shop '%s' (%s) was permanently deleted.", shopName, tenantCode)
        ));
    }

    @DeleteMapping("/shops")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> deleteAllShops(Authentication auth) {
        long count = tenantRepository.count();

        try {
            if (entityManager != null) {
                entityManager.createNativeQuery("UPDATE users SET tenant_id = NULL").executeUpdate();
                entityManager.createNativeQuery("UPDATE debtors SET tenant_id = NULL").executeUpdate();
                entityManager.createNativeQuery("UPDATE products SET tenant_id = NULL").executeUpdate();
                entityManager.createNativeQuery("UPDATE sales SET tenant_id = NULL").executeUpdate();
                entityManager.createNativeQuery("UPDATE stock_movements SET tenant_id = NULL").executeUpdate();
                entityManager.createNativeQuery("DELETE FROM admin_subscriptions").executeUpdate();
                entityManager.createNativeQuery("DELETE FROM tenants").executeUpdate();
            } else {
                List<Tenant> tenants = tenantRepository.findAll();
                for (Tenant tenant : tenants) {
                    try { subscriptionRepository.findByTenant(tenant).ifPresent(subscriptionRepository::delete); } catch (Exception ignored) {}
                    try {
                        List<User> users = userRepository.findByTenant(tenant);
                        for (User u : users) { u.setTenant(null); userRepository.save(u); }
                    } catch (Exception ignored) {}
                    try {
                        List<Product> products = productRepository.findByTenant(tenant);
                        for (Product p : products) { p.setTenant(null); productRepository.save(p); }
                    } catch (Exception ignored) {}
                    tenantRepository.delete(tenant);
                }
            }
        } catch (Exception e) {
            List<Tenant> tenants = tenantRepository.findAll();
            for (Tenant tenant : tenants) {
                try { subscriptionRepository.findByTenant(tenant).ifPresent(subscriptionRepository::delete); } catch (Exception ignored) {}
                try {
                    List<User> users = userRepository.findByTenant(tenant);
                    for (User u : users) { u.setTenant(null); userRepository.save(u); }
                } catch (Exception ignored) {}
                try {
                    List<Product> products = productRepository.findByTenant(tenant);
                    for (Product p : products) { p.setTenant(null); productRepository.save(p); }
                } catch (Exception ignored) {}
                try { tenantRepository.delete(tenant); } catch (Exception ignored) {}
            }
        }

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("ALL_SHOPS_CLEARED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "ADMIN");
            audit.setDetails("Administrator cleared all available stores. Store creation is now restricted to administrators only.");
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        return ResponseEntity.ok(Map.of(
            "message", "All existing stores have been removed successfully. Only administrators can now add stores.",
            "deletedCount", count
        ));
    }

    @PostMapping("/shops")
    public ResponseEntity<?> createShop(@RequestBody Map<String, Object> body, Authentication auth) {
        String name = (String) body.get("name");
        String ownerName = (String) body.get("ownerName");
        String ownerEmail = (String) body.get("ownerEmail");
        String ownerPhone = (String) body.get("ownerPhone");
        String businessType = (String) body.get("businessType");
        String username = (String) body.get("username");
        String password = (String) body.get("password");

        if (name == null || name.isBlank() || username == null || username.isBlank() || password == null || password.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of("error", "Shop name, username, and password (min 6 chars) are required."));
        }

        if (userRepository.existsByUsername(username.trim())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username already in use."));
        }

        String tenantCode = "SHP-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        Tenant tenant = new Tenant(tenantCode, name.trim(), ownerName, ownerEmail, ownerPhone, businessType);
        Tenant savedTenant = tenantRepository.save(tenant);

        User shopAdmin = User.builder()
                .username(username.trim())
                .passwordHash(passwordEncoder.encode(password))
                .fullName(ownerName != null && !ownerName.isBlank() ? ownerName.trim() : username.trim())
                .email(ownerEmail != null && !ownerEmail.isBlank() ? ownerEmail.trim() : null)
                .role("ADMIN")
                .tenant(savedTenant)
                .permissions("ALL")
                .isActive(true)
                .build();
        shopAdmin.setPhoneNumber(ownerPhone);
        userRepository.save(shopAdmin);

        // Create default subscription for this shop
        subscriptionService.createJuniorAdminSubscription(shopAdmin, null, BigDecimal.valueOf(1000.00), "Provisioned by Super Admin");

        return ResponseEntity.ok(Map.of(
            "message", "Shop '" + name + "' provisioned successfully.",
            "tenantCode", tenantCode,
            "username", username
        ));
    }

    // =========================================================================
    // 3. SUBSCRIPTION PLANS MANAGEMENT
    // =========================================================================

    @GetMapping("/plans")
    public ResponseEntity<List<SubscriptionPlan>> getPlans() {
        return ResponseEntity.ok(planRepository.findAll());
    }

    @PostMapping("/plans")
    public ResponseEntity<?> createPlan(@RequestBody Map<String, Object> body, Authentication auth) {
        String name = (String) body.get("name");
        Number feeNum = (Number) body.get("monthlyFee");
        String desc = (String) body.get("description");
        Number maxProd = (Number) body.get("maxProducts");
        Number maxCash = (Number) body.get("maxCashiers");
        Number maxAdmin = (Number) body.get("maxAdminSeats");
        Number extraPrice = (Number) body.get("extraSeatPriceKes");

        if (name == null || name.isBlank() || feeNum == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Plan name and monthly fee are required."));
        }

        SubscriptionPlan plan = new SubscriptionPlan(
                name.trim(),
                BigDecimal.valueOf(feeNum.doubleValue()),
                desc != null ? desc.trim() : "",
                maxProd != null ? maxProd.intValue() : null,
                maxCash != null ? maxCash.intValue() : null
        );

        if (maxAdmin != null) plan.setMaxAdminSeats(maxAdmin.intValue());
        if (extraPrice != null) plan.setExtraSeatPriceKes(BigDecimal.valueOf(extraPrice.doubleValue()));

        SubscriptionPlan saved = planRepository.save(plan);

        return ResponseEntity.ok(Map.of(
            "message", "Subscription plan created successfully.",
            "plan", saved
        ));
    }

    @PutMapping("/plans/{id}")
    public ResponseEntity<?> updatePlan(@PathVariable Long id, @RequestBody Map<String, Object> body, Authentication auth) {
        SubscriptionPlan plan = planRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Plan not found: " + id));

        if (body.containsKey("name")) plan.setName((String) body.get("name"));
        if (body.containsKey("monthlyFee")) plan.setMonthlyFee(BigDecimal.valueOf(((Number) body.get("monthlyFee")).doubleValue()));
        if (body.containsKey("description")) plan.setDescription((String) body.get("description"));
        if (body.containsKey("maxProducts")) plan.setMaxProducts(body.get("maxProducts") != null ? ((Number) body.get("maxProducts")).intValue() : null);
        if (body.containsKey("maxCashiers")) plan.setMaxCashiers(body.get("maxCashiers") != null ? ((Number) body.get("maxCashiers")).intValue() : null);
        if (body.containsKey("maxAdminSeats")) plan.setMaxAdminSeats(((Number) body.get("maxAdminSeats")).intValue());
        if (body.containsKey("extraSeatPriceKes")) plan.setExtraSeatPriceKes(BigDecimal.valueOf(((Number) body.get("extraSeatPriceKes")).doubleValue()));
        if (body.containsKey("isActive")) plan.setIsActive((Boolean) body.get("isActive"));

        SubscriptionPlan saved = planRepository.save(plan);
        return ResponseEntity.ok(Map.of("message", "Plan updated successfully.", "plan", saved));
    }

    // =========================================================================
    // 4. JUNIOR ADMIN MANAGEMENT & USER SUSPENSION CONTROLS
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
            m.put("isSuspended", u.getIsSuspended());
            m.put("shopName", u.getTenant() != null ? u.getTenant().getName() : "Platform Default");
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
                : BigDecimal.valueOf(1000.00);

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
        AdminSubscription sub = subscriptionService.createJuniorAdminSubscription(savedUser, null, monthlyFee, notes);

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
        user.setIsSuspended(!user.getIsActive());
        userRepository.save(user);

        subscriptionRepository.findByUserId(id).ifPresent(sub -> {
            subscriptionService.toggleSuspension(sub.getId(), auth != null ? auth.getName() : "SUPER_ADMIN");
        });

        return ResponseEntity.ok(Map.of(
            "id", user.getId(),
            "isActive", user.getIsActive(),
            "isSuspended", user.getIsSuspended(),
            "message", "User " + user.getUsername() + " status is now " + (user.getIsActive() ? "active" : "suspended")
        ));
    }

    @PutMapping("/users/{id}/unsuspend")
    public ResponseEntity<?> unsuspendUser(@PathVariable Long id, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        user.setIsSuspended(false);
        user.setIsActive(true);
        user.setFailedLoginAttempts(0);
        user.setLockoutUntil(null);
        userRepository.save(user);

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("USER_UNSUSPENDED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "SUPER_ADMIN");
            audit.setDetails("User account " + user.getUsername() + " was un-suspended and unlocked.");
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        return ResponseEntity.ok(Map.of(
            "message", "Account for user " + user.getUsername() + " has been successfully unsuspended and unlocked.",
            "username", user.getUsername(),
            "isActive", true,
            "isSuspended", false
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
        subscriptionRepository.findByUserId(id).ifPresent(sub -> {
            List<SubscriptionPayment> payments = paymentRepository.findBySubscriptionIdOrderByPaymentDateDesc(sub.getId());
            paymentRepository.deleteAll(payments);
            subscriptionRepository.delete(sub);
        });

        userRepository.delete(user);
        return ResponseEntity.ok(Map.of("message", "Junior Admin account '" + username + "' deleted successfully."));
    }

    // =========================================================================
    // 5. PAYMENT CONFIRMATIONS & AUDIT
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

    @GetMapping("/audit-logs")
    public ResponseEntity<List<Map<String, Object>>> getAuditLogs() {
        try {
            List<AuditLog> logs = auditLogRepository.findTop100ByOrderByTimestampDesc();
            List<Map<String, Object>> result = logs.stream().map(log -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", log.getId());
                m.put("action", log.getAction());
                m.put("productId", log.getProductId());
                m.put("productName", log.getProductName());
                m.put("imageSource", log.getImageSource());
                m.put("performedByUsername", log.getPerformedByUsername());
                m.put("username", log.getPerformedByUsername() != null ? log.getPerformedByUsername() : "SYSTEM");
                m.put("entityName", log.getProductName() != null ? log.getProductName() : (log.getAction() != null ? log.getAction() : "System Event"));
                m.put("details", log.getDetails());
                m.put("timestamp", log.getTimestamp() != null ? log.getTimestamp().toString() : null);
                return m;
            }).collect(Collectors.toList());
            return ResponseEntity.ok(result);
        } catch (Exception e) {
            return ResponseEntity.ok(new ArrayList<>());
        }
    }

    // =========================================================================
    // 6. LOGIN ACTIVITY & SYSTEM HEALTH
    // =========================================================================

    @GetMapping("/login-activity")
    public ResponseEntity<List<Map<String, Object>>> getLoginActivity() {
        try {
            List<LoginActivity> activities = loginActivityRepository.findTop100ByOrderByCreatedAtDesc();
            List<Map<String, Object>> list = activities.stream().map(a -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", a.getId());
                m.put("username", a.getUsername() != null ? a.getUsername() : (a.getUser() != null ? a.getUser().getUsername() : "Anonymous"));
                m.put("action", a.getAction());
                m.put("ipAddress", a.getIpAddress());
                m.put("deviceInfo", a.getDeviceInfo());
                m.put("success", a.getSuccess());
                m.put("details", a.getDetails());
                m.put("createdAt", a.getCreatedAt() != null ? a.getCreatedAt().toString() : null);
                return m;
            }).collect(Collectors.toList());
            return ResponseEntity.ok(list);
        } catch (Exception e) {
            return ResponseEntity.ok(new ArrayList<>());
        }
    }

    @GetMapping("/system-health")
    public ResponseEntity<Map<String, Object>> getSystemHealth() {
        try {
            Runtime runtime = Runtime.getRuntime();
            long totalMemory = runtime.totalMemory() / (1024 * 1024);
            long freeMemory = runtime.freeMemory() / (1024 * 1024);
            long usedMemory = totalMemory - freeMemory;

            long totalShops = 0, activeShops = 0, totalUsers = 0, activeSubs = 0;
            try { totalShops = tenantRepository.count(); } catch (Exception ignored) {}
            try { activeShops = tenantRepository.countByStatus(Tenant.Status.ACTIVE); } catch (Exception ignored) {}
            try { totalUsers = userRepository.count(); } catch (Exception ignored) {}
            try { activeSubs = subscriptionRepository.count(); } catch (Exception ignored) {}

            Map<String, Object> health = new LinkedHashMap<>();
            health.put("status", "HEALTHY");
            health.put("platform", "Mama Velma Smart Shop");
            health.put("totalMemoryMb", totalMemory);
            health.put("usedMemoryMb", usedMemory);
            health.put("freeMemoryMb", freeMemory);
            health.put("totalShops", totalShops);
            health.put("activeShops", activeShops);
            health.put("totalUsers", totalUsers);
            health.put("activeSubscriptions", activeSubs);
            health.put("timestamp", java.time.LocalDateTime.now().toString());
            return ResponseEntity.ok(health);
        } catch (Exception e) {
            Map<String, Object> fallback = new LinkedHashMap<>();
            fallback.put("status", "DEGRADED");
            fallback.put("platform", "Mama Velma Smart Shop");
            fallback.put("error", e.getMessage());
            fallback.put("timestamp", java.time.LocalDateTime.now().toString());
            return ResponseEntity.ok(fallback);
        }
    }

    // =========================================================================
    // 7. THREAT DETECTION & EMERGENCY SECURITY CONTROLS
    // =========================================================================

    @GetMapping("/security/alerts")
    public ResponseEntity<List<SecurityAlert>> getSecurityAlerts() {
        return ResponseEntity.ok(securityAlertService.getRecentAlerts());
    }

    @PutMapping("/security/alerts/{id}/resolve")
    public ResponseEntity<?> resolveSecurityAlert(@PathVariable Long id, Authentication auth) {
        String adminUser = auth != null ? auth.getName() : "SUPER_ADMIN";
        SecurityAlert resolved = securityAlertService.resolveAlert(id, adminUser);
        return ResponseEntity.ok(Map.of("message", "Alert resolved successfully", "alert", resolved));
    }

    @PostMapping("/security/emergency-lockdown")
    public ResponseEntity<?> emergencyLockdown(@RequestBody(required = false) Map<String, String> body, Authentication auth) {
        String targetUsername = body != null ? body.get("username") : null;
        String reason = body != null && body.containsKey("reason") ? body.get("reason") : "Emergency administrative security lockdown";

        if (targetUsername != null && !targetUsername.isBlank()) {
            userRepository.findByUsernameIgnoreCase(targetUsername.trim()).ifPresent(u -> {
                u.setIsSuspended(true);
                u.setLockoutUntil(java.time.LocalDateTime.now().plusHours(24));
                userRepository.save(u);
            });
        }

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("EMERGENCY_LOCKDOWN");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "SUPER_ADMIN");
            audit.setDetails("Triggered emergency security lockdown: " + reason + (targetUsername != null ? " on user " + targetUsername : ""));
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        securityAlertService.raiseAlert("CRITICAL", "EMERGENCY_LOCKDOWN", targetUsername, "SYSTEM", reason);

        return ResponseEntity.ok(Map.of(
            "message", "Emergency security lockdown successfully applied.",
            "target", targetUsername != null ? targetUsername : "SYSTEM_WIDE",
            "reason", reason
        ));
    }
}
