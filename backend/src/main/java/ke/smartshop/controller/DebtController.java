package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import ke.smartshop.service.DebtService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/debts")
public class DebtController {

    private final DebtService debtService;
    private final DebtRepository debtRepository;
    private final DebtorRepository debtorRepository;
    private final DebtPaymentRepository paymentRepository;
    private final DebtSettlementReceiptRepository settlementReceiptRepository;
    private final CustomerMoneyRepository customerMoneyRepository;
    private final UserRepository userRepository;
    private final ke.smartshop.service.TenantResolverService tenantResolver;

    public DebtController(DebtService debtService,
                          DebtRepository debtRepository,
                          DebtorRepository debtorRepository,
                          DebtPaymentRepository paymentRepository,
                          DebtSettlementReceiptRepository settlementReceiptRepository,
                          CustomerMoneyRepository customerMoneyRepository,
                          UserRepository userRepository,
                          ke.smartshop.service.TenantResolverService tenantResolver) {
        this.debtService = debtService;
        this.debtRepository = debtRepository;
        this.debtorRepository = debtorRepository;
        this.paymentRepository = paymentRepository;
        this.settlementReceiptRepository = settlementReceiptRepository;
        this.customerMoneyRepository = customerMoneyRepository;
        this.userRepository = userRepository;
        this.tenantResolver = tenantResolver;
    }

    // =========================================================================
    // DASHBOARD & ANALYTICS
    // =========================================================================

    @GetMapping("/dashboard")
    public ResponseEntity<Map<String, Object>> getDashboard() {
        return ResponseEntity.ok(debtService.getDashboardAnalytics());
    }

    // =========================================================================
    // DEBTORS ENDPOINTS
    // =========================================================================

    @GetMapping("/debtors")
    public ResponseEntity<List<Map<String, Object>>> getDebtors(
            @RequestParam(required = false) String search,
            Authentication auth) {

        Long tenantId = tenantResolver.resolveTenantId(auth);
        List<Debtor> debtors;
        if (tenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            if (search != null && !search.isBlank()) {
                debtors = debtorRepository.searchDebtorsByTenant(search.trim(), tenantId);
            } else {
                debtors = debtorRepository.findByTenantOrGlobal(tenantId);
            }
        } else {
            if (search != null && !search.isBlank()) {
                debtors = debtorRepository.searchDebtors(search.trim());
            } else {
                debtors = debtorRepository.findByIsActiveTrueOrderByFullNameAsc();
            }
        }

        List<Map<String, Object>> list = debtors.stream().map(d -> {
            Map<String, Object> map = debtService.mapDebtor(d);
            BigDecimal totalOwed = debtRepository.getTotalOwedByDebtor(d.getId());
            BigDecimal totalPaid = debtRepository.getTotalPaidByDebtor(d.getId());
            BigDecimal balance = debtRepository.getRemainingBalanceByDebtor(d.getId());
            BigDecimal heldBalance = customerMoneyRepository.sumHeldByDebtorId(d.getId());
            map.put("totalOwed", totalOwed);
            map.put("totalPaid", totalPaid);
            map.put("currentBalance", balance);
            map.put("currentCustomerHeldBalance", heldBalance != null ? heldBalance : BigDecimal.ZERO);
            return map;
        }).collect(Collectors.toList());

        return ResponseEntity.ok(list);
    }

    @GetMapping("/debtors/{id}")
    public ResponseEntity<?> getDebtor(@PathVariable Long id, Authentication auth) {
        Optional<Debtor> opt = debtorRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        Debtor d = opt.get();
        if (d.getTenant() != null && !tenantResolver.canAccessTenant(auth, d.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: debtor belongs to another store"));
        }
        return ResponseEntity.ok(debtService.mapDebtor(d));
    }

    @PostMapping("/debtors")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> createDebtor(@RequestBody Map<String, Object> body, Authentication auth) {
        User creator = resolveUser(auth);
        String fullName = getString(body, "fullName");
        String phone = getString(body, "phone");
        String email = getString(body, "email");
        String idNumber = getString(body, "idNumber");
        String address = getString(body, "address");
        String notes = getString(body, "notes");

        try {
            Debtor debtor = debtService.registerDebtor(fullName, phone, email, idNumber, address, notes, creator);
            return ResponseEntity.ok(debtService.mapDebtor(debtor));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to register debtor: " + e.getMessage()));
        }
    }

    @PutMapping("/debtors/{id}")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> updateDebtor(@PathVariable Long id, @RequestBody Map<String, Object> body, Authentication auth) {
        Optional<Debtor> existingOpt = debtorRepository.findById(id);
        if (existingOpt.isEmpty()) return ResponseEntity.notFound().build();
        Debtor existing = existingOpt.get();
        if (existing.getTenant() != null && !tenantResolver.canAccessTenant(auth, existing.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: debtor belongs to another store"));
        }
        User modifier = resolveUser(auth);
        try {
            Debtor debtor = debtService.updateDebtor(
                    id,
                    getString(body, "fullName"),
                    getString(body, "phone"),
                    getString(body, "email"),
                    getString(body, "idNumber"),
                    getString(body, "address"),
                    getString(body, "notes"),
                    modifier
            );
            return ResponseEntity.ok(debtService.mapDebtor(debtor));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to update debtor: " + e.getMessage()));
        }
    }

    @GetMapping("/debtors/{id}/statement")
    public ResponseEntity<?> getDebtorStatement(@PathVariable Long id, Authentication auth) {
        Optional<Debtor> opt = debtorRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        if (opt.get().getTenant() != null && !tenantResolver.canAccessTenant(auth, opt.get().getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: debtor belongs to another store"));
        }
        try {
            return ResponseEntity.ok(debtService.getDebtorStatement(id));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.notFound().build();
        }
    }

    // =========================================================================
    // DEBTS ENDPOINTS
    // =========================================================================

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getDebts(
            @RequestParam(required = false) Long debtorId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String debtType,
            @RequestParam(required = false) String search,
            Authentication auth) {

        List<Debt> debts;

        if (debtorId != null && debtorId > 0) {
            debts = debtRepository.findByDebtorIdOrderByCreatedAtDesc(debtorId);
        } else if (status != null && !status.isBlank() && !status.equalsIgnoreCase("ALL")) {
            debts = debtRepository.findByStatusOrderByCreatedAtDesc(status.toUpperCase());
        } else if (debtType != null && !debtType.isBlank() && !debtType.equalsIgnoreCase("ALL")) {
            debts = debtRepository.findByDebtTypeOrderByCreatedAtDesc(debtType.toUpperCase());
        } else {
            debts = debtRepository.findAllOrderByCreatedAtDesc();
        }

        // Filter by tenant if multi-tenancy is active
        Long tenantId = tenantResolver.resolveTenantId(auth);
        if (tenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            debts = debts.stream().filter(d -> {
                if (d.getDebtor() == null) return false;
                Tenant t = d.getDebtor().getTenant();
                return t == null || t.getId().equals(tenantId);
            }).collect(Collectors.toList());
        }

        // Recalculate status for overdue dynamic checks
        debts.forEach(debt -> debt.recalculateStatus());

        if (search != null && !search.isBlank()) {
            String q = search.trim().toLowerCase();
            debts = debts.stream().filter(d -> {
                String name = d.getDebtor() != null && d.getDebtor().getFullName() != null ? d.getDebtor().getFullName().toLowerCase() : "";
                String phone = d.getDebtor() != null && d.getDebtor().getPhone() != null ? d.getDebtor().getPhone().toLowerCase() : "";
                String ref = d.getDebtReference() != null ? d.getDebtReference().toLowerCase() : "";
                String reason = d.getReason() != null ? d.getReason().toLowerCase() : "";
                return name.contains(q) || phone.contains(q) || ref.contains(q) || reason.contains(q);
            }).collect(Collectors.toList());
        }

        return ResponseEntity.ok(debts.stream().map(debtService::mapDebt).collect(Collectors.toList()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getDebt(@PathVariable Long id, Authentication auth) {
        Optional<Debt> opt = debtRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        Debt d = opt.get();
        if (d.getDebtor() != null && d.getDebtor().getTenant() != null
                && !tenantResolver.canAccessTenant(auth, d.getDebtor().getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: debt belongs to another store"));
        }
        d.recalculateStatus();
        Map<String, Object> map = debtService.mapDebt(d);
        List<DebtPayment> payments = paymentRepository.findByDebtIdOrderByPaymentDateDescCreatedAtDesc(d.getId());
        map.put("payments", payments.stream().map(debtService::mapPayment).collect(Collectors.toList()));
        return ResponseEntity.ok(map);
    }

    @PostMapping
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> recordDebt(@RequestBody Map<String, Object> body, Authentication auth) {
        User creator = resolveUser(auth);

        try {
            Long debtorId = getLong(body, "debtorId");
            String newDebtorName = getString(body, "newDebtorName");
            String newDebtorPhone = getString(body, "newDebtorPhone");
            String debtType = getString(body, "debtType");
            String reason = getString(body, "reason");
            BigDecimal originalAmount = getBigDecimal(body, "originalAmount");

            LocalDate debtDate = parseDate(getString(body, "debtDate"));
            LocalDate dueDate = parseDate(getString(body, "dueDate"));

            BigDecimal initialPayment = getBigDecimal(body, "initialPayment");
            String paymentMethod = getString(body, "paymentMethod");
            String paymentRef = getString(body, "paymentReference");
            String notes = getString(body, "notes");
            Long productId = getLong(body, "productId");

            Debt debt = debtService.recordNewDebt(
                    debtorId,
                    newDebtorName,
                    newDebtorPhone,
                    debtType,
                    reason,
                    originalAmount,
                    debtDate,
                    dueDate,
                    initialPayment,
                    paymentMethod,
                    paymentRef,
                    notes,
                    productId,
                    creator
            );

            return ResponseEntity.ok(debtService.mapDebt(debt));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to record debt: " + e.getMessage()));
        }
    }

    // =========================================================================
    // PAYMENTS ENDPOINTS
    // =========================================================================

    @PostMapping("/payments")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> recordPayment(@RequestBody Map<String, Object> body, Authentication auth) {
        User receiver = resolveUser(auth);

        try {
            Long debtId = getLong(body, "debtId");
            if (debtId == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "Valid debtId is required"));
            }

            BigDecimal amount = getBigDecimal(body, "amount");
            String paymentMethod = getString(body, "paymentMethod");
            String paymentReference = getString(body, "paymentReference");
            LocalDate paymentDate = parseDate(getString(body, "paymentDate"));
            String notes = getString(body, "notes");

            DebtPayment payment = debtService.recordPayment(
                    debtId,
                    amount,
                    paymentMethod,
                    paymentReference,
                    paymentDate,
                    notes,
                    receiver
            );

            return ResponseEntity.ok(debtService.mapPayment(payment));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to record payment: " + e.getMessage()));
        }
    }

    @GetMapping("/payments")
    public ResponseEntity<List<Map<String, Object>>> getPayments(
            @RequestParam(required = false) Long debtId,
            @RequestParam(required = false) Long debtorId,
            Authentication auth) {

        List<DebtPayment> list;
        if (debtId != null) {
            list = paymentRepository.findByDebtIdOrderByPaymentDateDescCreatedAtDesc(debtId);
        } else if (debtorId != null) {
            list = paymentRepository.findByDebtorIdOrderByPaymentDateDescCreatedAtDesc(debtorId);
        } else {
            list = paymentRepository.findAllOrderByCreatedAtDesc();
        }

        Long tenantId = tenantResolver.resolveTenantId(auth);
        if (tenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            list = list.stream()
                    .filter(p -> p.getDebtor() != null && (p.getDebtor().getTenant() == null || p.getDebtor().getTenant().getId().equals(tenantId)))
                    .collect(Collectors.toList());
        }

        return ResponseEntity.ok(list.stream().map(debtService::mapPayment).collect(Collectors.toList()));
    }

    @GetMapping("/payments/{id}")
    public ResponseEntity<?> getPaymentReceipt(@PathVariable Long id, Authentication auth) {
        Optional<DebtPayment> opt = paymentRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        DebtPayment p = opt.get();
        if (p.getDebtor() != null && p.getDebtor().getTenant() != null
                && !tenantResolver.canAccessTenant(auth, p.getDebtor().getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: payment belongs to another store"));
        }
        return ResponseEntity.ok(debtService.mapPayment(p));
    }

    // =========================================================================
    // AUTOMATIC CUSTOMER DEBT SETTLEMENT & OVERPAYMENT TRANSFER ENDPOINTS
    // =========================================================================

    @GetMapping("/debtors/{id}/allocation-preview")
    public ResponseEntity<?> previewAllocation(
            @PathVariable Long id,
            @RequestParam BigDecimal amount,
            Authentication auth) {
        Optional<Debtor> opt = debtorRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        if (opt.get().getTenant() != null && !tenantResolver.canAccessTenant(auth, opt.get().getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: debtor belongs to another store"));
        }
        try {
            return ResponseEntity.ok(debtService.previewCustomerPaymentAllocation(id, amount));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/customer-payments")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> recordCustomerSettlement(@RequestBody Map<String, Object> body, Authentication auth) {
        Long debtorId = getLong(body, "debtorId");
        if (debtorId == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Valid debtorId is required"));
        }
        Optional<Debtor> opt = debtorRepository.findById(debtorId);
        if (opt.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Customer not found"));
        }
        if (opt.get().getTenant() != null && !tenantResolver.canAccessTenant(auth, opt.get().getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: customer belongs to another store"));
        }

        User receiver = resolveUser(auth);
        try {
            BigDecimal amount = getBigDecimal(body, "amount");
            String paymentMethod = getString(body, "paymentMethod");
            String externalRef = getString(body, "paymentReference");
            LocalDate paymentDate = parseDate(getString(body, "paymentDate"));
            String notes = getString(body, "notes");
            String idempotencyKey = getString(body, "idempotencyKey");

            DebtSettlementReceipt receipt = debtService.recordCustomerPaymentAllocation(
                    debtorId, amount, paymentMethod, externalRef, paymentDate, notes, idempotencyKey, receiver
            );
            return ResponseEntity.ok(debtService.mapSettlementReceipt(receipt));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to process customer settlement: " + e.getMessage()));
        }
    }

    @GetMapping("/settlements")
    public ResponseEntity<Map<String, Object>> getSettlements(
            @RequestParam(required = false) Long debtorId,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate,
            @RequestParam(required = false) String paymentMethod,
            @RequestParam(required = false) String status,
            Authentication auth) {
        Long tenantId = tenantResolver.resolveTenantId(auth);
        boolean isSuper = tenantResolver.isSuperAdmin(auth);
        return ResponseEntity.ok(debtService.getSettlementReports(
                debtorId,
                parseDate(startDate),
                parseDate(endDate),
                paymentMethod,
                status,
                tenantId,
                isSuper
        ));
    }

    @GetMapping("/settlements/{id}")
    public ResponseEntity<?> getSettlementReceipt(@PathVariable Long id, Authentication auth) {
        Optional<DebtSettlementReceipt> opt = settlementReceiptRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        DebtSettlementReceipt r = opt.get();
        Tenant t = r.getTenant() != null ? r.getTenant() : (r.getDebtor() != null ? r.getDebtor().getTenant() : null);
        if (t != null && !tenantResolver.canAccessTenant(auth, t.getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: settlement belongs to another store"));
        }
        return ResponseEntity.ok(debtService.mapSettlementReceipt(r));
    }

    @PostMapping("/settlements/{id}/reverse")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> reverseSettlement(@PathVariable Long id, @RequestBody Map<String, Object> body, Authentication auth) {
        Optional<DebtSettlementReceipt> opt = settlementReceiptRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        DebtSettlementReceipt r = opt.get();
        Tenant t = r.getTenant() != null ? r.getTenant() : (r.getDebtor() != null ? r.getDebtor().getTenant() : null);
        if (t != null && !tenantResolver.canAccessTenant(auth, t.getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: settlement belongs to another store"));
        }

        User admin = resolveUser(auth);
        try {
            String reason = getString(body, "reason");
            DebtSettlementReceipt reversed = debtService.reverseSettlementReceipt(id, reason, admin);
            return ResponseEntity.ok(debtService.mapSettlementReceipt(reversed));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // =========================================================================
    // REMINDERS & OVERDUE
    // =========================================================================

    @GetMapping("/reminders")
    public ResponseEntity<Map<String, Object>> getReminders(Authentication auth) {
        LocalDate today = LocalDate.now();
        LocalDate nextWeek = today.plusDays(7);

        List<Debt> overdue = debtRepository.findOverdueDebts(today);
        List<Debt> upcoming = debtRepository.findUpcomingDebts(today, nextWeek);

        Long tenantId = tenantResolver.resolveTenantId(auth);
        if (tenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            overdue = overdue.stream()
                    .filter(d -> d.getDebtor() != null && (d.getDebtor().getTenant() == null || d.getDebtor().getTenant().getId().equals(tenantId)))
                    .collect(Collectors.toList());
            upcoming = upcoming.stream()
                    .filter(d -> d.getDebtor() != null && (d.getDebtor().getTenant() == null || d.getDebtor().getTenant().getId().equals(tenantId)))
                    .collect(Collectors.toList());
        }

        overdue.forEach(debt -> debt.recalculateStatus());
        upcoming.forEach(debt -> debt.recalculateStatus());

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("overdueDebts", overdue.stream().map(debtService::mapDebt).toList());
        resp.put("upcomingDebts", upcoming.stream().map(debtService::mapDebt).toList());
        resp.put("overdueCount", overdue.size());
        resp.put("upcomingCount", upcoming.size());

        return ResponseEntity.ok(resp);
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private User resolveUser(Authentication auth) {
        if (auth != null && auth.getName() != null) {
            return userRepository.findByUsernameIgnoreCase(auth.getName()).orElseGet(() ->
                userRepository.findByUsername(auth.getName()).orElse(null)
            );
        }
        return null;
    }

    private String getString(Map<String, Object> m, String k) {
        Object v = m.get(k);
        return v instanceof String s ? (s.isBlank() ? null : s.trim()) : null;
    }

    private Long getLong(Map<String, Object> m, String k) {
        Object v = m.get(k);
        if (v instanceof Number n) return n.longValue();
        if (v instanceof String s && !s.isBlank()) {
            try { return Long.parseLong(s.trim()); } catch (Exception ignored) {}
        }
        return null;
    }

    private BigDecimal getBigDecimal(Map<String, Object> m, String k) {
        Object v = m.get(k);
        if (v instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        if (v instanceof String s && !s.isBlank()) {
            try { return new BigDecimal(s.trim()); } catch (Exception ignored) {}
        }
        return BigDecimal.ZERO;
    }

    private LocalDate parseDate(String str) {
        if (str == null || str.isBlank()) return null;
        try {
            return LocalDate.parse(str.trim());
        } catch (Exception e) {
            return null;
        }
    }
}
