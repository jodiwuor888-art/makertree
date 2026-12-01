package ke.smartshop.controller;

import ke.smartshop.constant.Permissions;
import ke.smartshop.entity.*;
import ke.smartshop.repository.CustomerMoneyRepository;
import ke.smartshop.service.CustomerMoneyService;
import ke.smartshop.service.TenantResolverService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/customer-money")
public class CustomerMoneyController {

    private final CustomerMoneyService customerMoneyService;
    private final CustomerMoneyRepository moneyRepository;
    private final TenantResolverService tenantResolver;

    public CustomerMoneyController(CustomerMoneyService customerMoneyService,
                                   CustomerMoneyRepository moneyRepository,
                                   TenantResolverService tenantResolver) {
        this.customerMoneyService = customerMoneyService;
        this.moneyRepository = moneyRepository;
        this.tenantResolver = tenantResolver;
    }

    // =========================================================================
    // AUTHORIZATION HELPER
    // =========================================================================

    private boolean isAuthorized(Authentication auth, String permission, boolean allowUnconfiguredCashier) {
        Optional<User> callerOpt = tenantResolver.getCallerUser(auth);
        if (callerOpt.isEmpty()) return false;

        User user = callerOpt.get();
        if (Boolean.TRUE.equals(user.getIsSuspended()) || Boolean.FALSE.equals(user.getIsActive())) {
            return false;
        }
        if ("SUPER_ADMIN".equalsIgnoreCase(user.getRole()) || "ADMIN".equalsIgnoreCase(user.getRole())) {
            return true;
        }
        if (user.hasPermission(permission)) {
            return true;
        }
        // Standard cashiers whose accounts do not yet have granular permission strings set
        // can perform standard till actions (view, record, release, view reports) unless explicitly configured.
        if (allowUnconfiguredCashier && "CASHIER".equalsIgnoreCase(user.getRole())
                && (user.getPermissions() == null || user.getPermissions().isBlank())) {
            return true;
        }
        return false;
    }

    private ResponseEntity<Map<String, Object>> forbidden(String message) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", message));
    }

    private Long effectiveTenantId(Authentication auth) {
        if (tenantResolver.isSuperAdmin(auth)) {
            return null;
        }
        return tenantResolver.resolveTenantId(auth);
    }

    // =========================================================================
    // 1. DASHBOARD & STATS
    // =========================================================================

    @GetMapping("/dashboard")
    public ResponseEntity<?> getDashboard(Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to view Customer Money records.");
        }
        return ResponseEntity.ok(customerMoneyService.getDashboardAnalytics(effectiveTenantId(auth)));
    }

    // =========================================================================
    // 2. LIST & SEARCH
    // =========================================================================

    @GetMapping
    public ResponseEntity<?> getRecords(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to view Customer Money records.");
        }
        try {
            List<CustomerMoney> list = customerMoneyService.searchRecords(effectiveTenantId(auth), search, status);
            return ResponseEntity.ok(list.stream().map(this::toMoneyMap).collect(Collectors.toList()));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid status filter: " + e.getMessage()));
        }
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getRecord(@PathVariable Long id, Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to view Customer Money records.");
        }
        Optional<CustomerMoney> opt = moneyRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        CustomerMoney cm = opt.get();
        if (!tenantResolver.canAccessTenant(auth, cm.getTenant() != null ? cm.getTenant().getId() : null)) {
            return forbidden("Access denied: record belongs to another shop.");
        }
        Map<String, Object> result = toMoneyMap(cm);
        result.put("collections", customerMoneyService.getCollectionsForRecord(id).stream()
                .map(this::toCollectionMap).collect(Collectors.toList()));
        return ResponseEntity.ok(result);
    }

    // =========================================================================
    // 3. RECORD MONEY LEFT BEHIND
    // =========================================================================

    @PostMapping
    public ResponseEntity<?> recordMoney(@RequestBody Map<String, Object> body, Authentication auth) {
        if (!isAuthorized(auth, Permissions.RECORD_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to record customer money left behind.");
        }
        try {
            String customerName = getString(body, "customerName");
            String customerPhone = getString(body, "customerPhone");
            String reason = getString(body, "reason");
            String saleReference = getString(body, "saleReference");
            LocalDateTime recordedAt = parseDateTime(getString(body, "recordedAt"));

            Object amtObj = body.get("amount");
            if (amtObj == null || amtObj.toString().isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Amount is required."));
            }
            BigDecimal amount = new BigDecimal(amtObj.toString().trim());

            User creator = tenantResolver.getCallerUser(auth).orElse(null);
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

            CustomerMoney saved = customerMoneyService.recordMoney(
                    customerName, customerPhone, amount, reason, saleReference, recordedAt, creator, tenant
            );

            return ResponseEntity.ok(toMoneyMap(saved));
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid numeric amount format."));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to record customer money: " + e.getMessage()));
        }
    }

    // =========================================================================
    // 4. EDIT RECORD DETAILS
    // =========================================================================

    @PutMapping("/{id}")
    public ResponseEntity<?> editRecord(@PathVariable Long id,
                                        @RequestBody Map<String, Object> body,
                                        Authentication auth) {
        if (!isAuthorized(auth, Permissions.RECORD_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to edit customer money records.");
        }
        Optional<CustomerMoney> opt = moneyRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        CustomerMoney existing = opt.get();
        if (!tenantResolver.canAccessTenant(auth, existing.getTenant() != null ? existing.getTenant().getId() : null)) {
            return forbidden("Access denied: record belongs to another shop.");
        }
        try {
            String customerName = getString(body, "customerName");
            String customerPhone = getString(body, "customerPhone");
            String reason = getString(body, "reason");
            String saleReference = getString(body, "saleReference");
            BigDecimal newAmount = null;
            if (body.get("amount") != null && !body.get("amount").toString().isBlank()) {
                newAmount = new BigDecimal(body.get("amount").toString().trim());
            }

            User editor = tenantResolver.getCallerUser(auth).orElse(null);
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

            CustomerMoney updated = customerMoneyService.editRecord(
                    id, customerName, customerPhone, newAmount, reason, saleReference, editor, tenant
            );
            return ResponseEntity.ok(toMoneyMap(updated));
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid numeric amount format."));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to update record: " + e.getMessage()));
        }
    }

    // =========================================================================
    // 5. COLLECT MONEY (PARTIAL OR FULL)
    // =========================================================================

    @PostMapping("/{id}/collect")
    public ResponseEntity<?> collectMoney(@PathVariable Long id,
                                          @RequestBody Map<String, Object> body,
                                          Authentication auth) {
        if (!isAuthorized(auth, Permissions.RELEASE_CUSTOMER_MONEY, true)) {
            return forbidden("Authorization denied: you do not have permission to release customer money.");
        }
        Optional<CustomerMoney> opt = moneyRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        CustomerMoney existing = opt.get();
        if (!tenantResolver.canAccessTenant(auth, existing.getTenant() != null ? existing.getTenant().getId() : null)) {
            return forbidden("Access denied: record belongs to another shop.");
        }
        try {
            Object amtObj = body.get("amount");
            if (amtObj == null || amtObj.toString().isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Collection amount is required."));
            }
            BigDecimal amount = new BigDecimal(amtObj.toString().trim());

            String paymentMethod = getString(body, "paymentMethod");
            String recipientName = getString(body, "recipientName");
            String recipientPhone = getString(body, "recipientPhone");
            String notes = getString(body, "notes");
            String idempotencyKey = getString(body, "idempotencyKey");

            User cashier = tenantResolver.getCallerUser(auth).orElse(null);
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

            CustomerMoneyCollection collection = customerMoneyService.collectMoney(
                    id, amount, paymentMethod, recipientName, recipientPhone, notes, idempotencyKey, cashier, tenant
            );

            return ResponseEntity.ok(toCollectionMap(collection));
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid numeric collection amount."));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to process collection: " + e.getMessage()));
        }
    }

    // =========================================================================
    // 6. CANCEL RECORD (STRICTLY ADMIN OR EXPLICIT CANCEL PERMISSION)
    // =========================================================================

    @PostMapping("/{id}/cancel")
    public ResponseEntity<?> cancelRecord(@PathVariable Long id,
                                          @RequestBody Map<String, Object> body,
                                          Authentication auth) {
        if (!isAuthorized(auth, Permissions.CANCEL_CUSTOMER_MONEY, false)) {
            return forbidden("Authorization denied: only Administrators or authorized supervisors can cancel customer money records.");
        }
        Optional<CustomerMoney> opt = moneyRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        CustomerMoney existing = opt.get();
        if (!tenantResolver.canAccessTenant(auth, existing.getTenant() != null ? existing.getTenant().getId() : null)) {
            return forbidden("Access denied: record belongs to another shop.");
        }
        try {
            String reason = getString(body, "reason");
            if (reason == null || reason.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Cancellation reason is required."));
            }

            User adminUser = tenantResolver.getCallerUser(auth).orElse(null);
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

            CustomerMoney cancelled = customerMoneyService.cancelRecord(id, reason, adminUser, tenant);
            return ResponseEntity.ok(toMoneyMap(cancelled));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to cancel record: " + e.getMessage()));
        }
    }

    // =========================================================================
    // 7. COLLECTION HISTORY & AUDIT TRAIL
    // =========================================================================

    @GetMapping("/collections")
    public ResponseEntity<?> getAllCollections(
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate,
            @RequestParam(required = false) String customer,
            @RequestParam(required = false) String staff,
            Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to view collection history.");
        }
        LocalDateTime start = (startDate != null && !startDate.isBlank())
                ? LocalDate.parse(startDate).atStartOfDay() : null;
        LocalDateTime end = (endDate != null && !endDate.isBlank())
                ? LocalDate.parse(endDate).atTime(LocalTime.MAX) : null;

        List<CustomerMoneyCollection> list = customerMoneyService.getAllCollections(
                effectiveTenantId(auth), start, end, customer, staff
        );
        return ResponseEntity.ok(list.stream().map(this::toCollectionMap).collect(Collectors.toList()));
    }

    @GetMapping("/{id}/collections")
    public ResponseEntity<?> getCollections(@PathVariable Long id, Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY, true)) {
            return forbidden("You do not have permission to view collection history.");
        }
        Optional<CustomerMoney> opt = moneyRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        if (!tenantResolver.canAccessTenant(auth, opt.get().getTenant() != null ? opt.get().getTenant().getId() : null)) {
            return forbidden("Access denied: record belongs to another shop.");
        }
        List<CustomerMoneyCollection> list = customerMoneyService.getCollectionsForRecord(id);
        return ResponseEntity.ok(list.stream().map(this::toCollectionMap).collect(Collectors.toList()));
    }

    @GetMapping("/{id}/audit-logs")
    public ResponseEntity<?> getAuditLogs(@PathVariable Long id, Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY_AUDIT, true)) {
            return forbidden("You do not have permission to view audit history.");
        }
        Optional<CustomerMoney> opt = moneyRepository.findById(id);
        if (opt.isEmpty()) return ResponseEntity.notFound().build();
        if (!tenantResolver.canAccessTenant(auth, opt.get().getTenant() != null ? opt.get().getTenant().getId() : null)) {
            return forbidden("Access denied: record belongs to another shop.");
        }
        List<CustomerMoneyAuditLog> list = customerMoneyService.getAuditLogsForRecord(id);
        return ResponseEntity.ok(list.stream().map(this::toAuditMap).collect(Collectors.toList()));
    }

    // =========================================================================
    // 8. REPORTS (FILTERED BY DATE RANGE, CUSTOMER, STAFF, STATUS)
    // =========================================================================

    @GetMapping("/reports")
    public ResponseEntity<?> getReports(
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate,
            @RequestParam(required = false) String customer,
            @RequestParam(required = false) String staff,
            @RequestParam(required = false) String status,
            Authentication auth) {
        if (!isAuthorized(auth, Permissions.VIEW_CUSTOMER_MONEY_REPORTS, true)) {
            return forbidden("You do not have permission to view customer money reports.");
        }
        try {
            LocalDateTime start = (startDate != null && !startDate.isBlank())
                    ? LocalDate.parse(startDate).atStartOfDay()
                    : LocalDate.now().minusDays(30).atStartOfDay();

            LocalDateTime end = (endDate != null && !endDate.isBlank())
                    ? LocalDate.parse(endDate).atTime(LocalTime.MAX)
                    : LocalDate.now().atTime(LocalTime.MAX);

            List<CustomerMoney> records = customerMoneyService.getReportRecords(
                    effectiveTenantId(auth), start, end, customer, staff, status
            );

            BigDecimal totalOriginal = BigDecimal.ZERO;
            BigDecimal totalCollected = BigDecimal.ZERO;
            BigDecimal totalRemaining = BigDecimal.ZERO;

            for (CustomerMoney r : records) {
                if (r.getStatus() != CustomerMoney.Status.CANCELLED) {
                    totalOriginal = totalOriginal.add(r.getAmount() != null ? r.getAmount() : BigDecimal.ZERO);
                    totalCollected = totalCollected.add(r.getAmountCollected() != null ? r.getAmountCollected() : BigDecimal.ZERO);
                    totalRemaining = totalRemaining.add(r.getRemainingBalance() != null ? r.getRemainingBalance() : BigDecimal.ZERO);
                }
            }

            Map<String, Object> response = new LinkedHashMap<>();
            response.put("records", records.stream().map(this::toMoneyMap).collect(Collectors.toList()));
            response.put("recordCount", records.size());
            response.put("totalOriginal", totalOriginal);
            response.put("totalCollected", totalCollected);
            response.put("totalRemaining", totalRemaining);
            response.put("startDate", start.toLocalDate().toString());
            response.put("endDate", end.toLocalDate().toString());
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid filter parameter: " + e.getMessage()));
        }
    }

    // =========================================================================
    // HELPERS & DTO MAP CONVERTERS
    // =========================================================================

    private String getString(Map<String, Object> body, String key) {
        Object val = body.get(key);
        return val != null ? val.toString().trim() : null;
    }

    private LocalDateTime parseDateTime(String str) {
        if (str == null || str.isBlank()) return null;
        try {
            return LocalDateTime.parse(str.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private Map<String, Object> toMoneyMap(CustomerMoney cm) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", cm.getId());
        m.put("referenceNumber", cm.getReferenceNumber());
        m.put("customerName", cm.getCustomerName());
        m.put("customerPhone", cm.getCustomerPhone());
        m.put("amount", cm.getAmount());
        m.put("amountCollected", cm.getAmountCollected());
        m.put("remainingBalance", cm.getRemainingBalance());
        m.put("status", cm.getStatus() != null ? cm.getStatus().name() : "UNCLAIMED");
        m.put("reason", cm.getReason());
        m.put("saleReference", cm.getSaleReference());
        m.put("recordedAt", cm.getRecordedAt());
        m.put("staffName", cm.getCreatedBy() != null ? cm.getCreatedBy().getFullName() : "Staff");
        m.put("staffUsername", cm.getCreatedBy() != null ? cm.getCreatedBy().getUsername() : null);
        m.put("cancellationReason", cm.getCancellationReason());
        m.put("cancelledBy", cm.getCancelledBy() != null ? cm.getCancelledBy().getFullName() : null);
        m.put("cancelledAt", cm.getCancelledAt());
        m.put("updatedAt", cm.getUpdatedAt());
        return m;
    }

    private Map<String, Object> toCollectionMap(CustomerMoneyCollection col) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", col.getId());
        m.put("receiptNumber", col.getReceiptNumber());
        m.put("moneyId", col.getCustomerMoney().getId());
        m.put("moneyReference", col.getCustomerMoney().getReferenceNumber());
        m.put("customerName", col.getCustomerMoney().getCustomerName());
        m.put("customerPhone", col.getCustomerMoney().getCustomerPhone());
        m.put("originalAmount", col.getCustomerMoney().getAmount());
        m.put("amountCollected", col.getAmountCollected());
        m.put("previousBalance", col.getPreviousBalance());
        m.put("remainingBalance", col.getRemainingBalance());
        m.put("collectionDate", col.getCollectionDate());
        m.put("paymentMethod", col.getPaymentMethod());
        m.put("recipientName", col.getRecipientName());
        m.put("recipientPhone", col.getRecipientPhone());
        m.put("releasedByName", col.getReleasedBy() != null ? col.getReleasedBy().getFullName() : "Staff");
        m.put("notes", col.getNotes());
        return m;
    }

    private Map<String, Object> toAuditMap(CustomerMoneyAuditLog log) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", log.getId());
        m.put("action", log.getAction());
        m.put("description", log.getDescription());
        m.put("performedByName", log.getPerformedBy() != null ? log.getPerformedBy().getFullName() : "System");
        m.put("performedAt", log.getPerformedAt());
        m.put("previousBalance", log.getPreviousBalance());
        m.put("newBalance", log.getNewBalance());
        return m;
    }
}
