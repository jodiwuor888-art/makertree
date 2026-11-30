package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.CustomerMoneyRepository;
import ke.smartshop.service.CustomerMoneyService;
import ke.smartshop.service.TenantResolverService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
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
    // 1. DASHBOARD & STATS
    // =========================================================================

    @GetMapping("/dashboard")
    public ResponseEntity<Map<String, Object>> getDashboard(Authentication auth) {
        Long tenantId = tenantResolver.resolveTenantId(auth);
        return ResponseEntity.ok(customerMoneyService.getDashboardAnalytics(tenantId));
    }

    // =========================================================================
    // 2. LIST & SEARCH
    // =========================================================================

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getRecords(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            Authentication auth) {

        Long tenantId = tenantResolver.resolveTenantId(auth);
        List<CustomerMoney> list = customerMoneyService.searchRecords(tenantId, search, status);
        return ResponseEntity.ok(list.stream().map(this::toMoneyMap).collect(Collectors.toList()));
    }

    @GetMapping("/{id}")
    public ResponseEntity<?> getRecord(@PathVariable Long id, Authentication auth) {
        return moneyRepository.findById(id)
                .map(cm -> ResponseEntity.ok(toMoneyMap(cm)))
                .orElse(ResponseEntity.notFound().build());
    }

    // =========================================================================
    // 3. RECORD MONEY LEFT BEHIND
    // =========================================================================

    @PostMapping
    public ResponseEntity<?> recordMoney(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            String customerName = (String) body.get("customerName");
            String customerPhone = (String) body.get("customerPhone");
            String reason = (String) body.get("reason");
            String saleReference = (String) body.get("saleReference");

            Object amtObj = body.get("amount");
            if (amtObj == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "Amount is required."));
            }
            BigDecimal amount = new BigDecimal(amtObj.toString());

            User creator = tenantResolver.getCallerUser(auth).orElse(null);
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

            CustomerMoney saved = customerMoneyService.recordMoney(
                    customerName, customerPhone, amount, reason, saleReference, creator, tenant
            );

            return ResponseEntity.ok(toMoneyMap(saved));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to record customer money: " + e.getMessage()));
        }
    }

    // =========================================================================
    // 4. COLLECT MONEY (PARTIAL OR FULL)
    // =========================================================================

    @PostMapping("/{id}/collect")
    public ResponseEntity<?> collectMoney(@PathVariable Long id,
                                          @RequestBody Map<String, Object> body,
                                          Authentication auth) {
        try {
            Object amtObj = body.get("amount");
            if (amtObj == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "Collection amount is required."));
            }
            BigDecimal amount = new BigDecimal(amtObj.toString());

            String paymentMethod = (String) body.get("paymentMethod");
            String recipientName = (String) body.get("recipientName");
            String recipientPhone = (String) body.get("recipientPhone");
            String notes = (String) body.get("notes");

            User cashier = tenantResolver.getCallerUser(auth).orElse(null);
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

            CustomerMoneyCollection collection = customerMoneyService.collectMoney(
                    id, amount, paymentMethod, recipientName, recipientPhone, notes, cashier, tenant
            );

            return ResponseEntity.ok(toCollectionMap(collection));
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.internalServerError().body(Map.of("error", "Failed to process collection: " + e.getMessage()));
        }
    }

    // =========================================================================
    // 5. CANCEL RECORD
    // =========================================================================

    @PostMapping("/{id}/cancel")
    public ResponseEntity<?> cancelRecord(@PathVariable Long id,
                                          @RequestBody Map<String, Object> body,
                                          Authentication auth) {
        try {
            String reason = (String) body.get("reason");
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
    // 6. COLLECTION HISTORY & AUDIT TRAIL
    // =========================================================================

    @GetMapping("/{id}/collections")
    public ResponseEntity<List<Map<String, Object>>> getCollections(@PathVariable Long id) {
        List<CustomerMoneyCollection> list = customerMoneyService.getCollectionsForRecord(id);
        return ResponseEntity.ok(list.stream().map(this::toCollectionMap).collect(Collectors.toList()));
    }

    @GetMapping("/{id}/audit-logs")
    public ResponseEntity<List<Map<String, Object>>> getAuditLogs(@PathVariable Long id) {
        List<CustomerMoneyAuditLog> list = customerMoneyService.getAuditLogsForRecord(id);
        return ResponseEntity.ok(list.stream().map(this::toAuditMap).collect(Collectors.toList()));
    }

    // =========================================================================
    // 7. REPORTS
    // =========================================================================

    @GetMapping("/reports")
    public ResponseEntity<List<Map<String, Object>>> getReports(
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate,
            @RequestParam(required = false) String status,
            Authentication auth) {

        Long tenantId = tenantResolver.resolveTenantId(auth);
        LocalDateTime start = (startDate != null && !startDate.isBlank())
                ? LocalDate.parse(startDate).atStartOfDay()
                : LocalDate.now().minusDays(30).atStartOfDay();

        LocalDateTime end = (endDate != null && !endDate.isBlank())
                ? LocalDate.parse(endDate).atTime(LocalTime.MAX)
                : LocalDate.now().atTime(LocalTime.MAX);

        CustomerMoney.Status st = null;
        if (status != null && !status.isBlank() && !status.equalsIgnoreCase("ALL")) {
            st = CustomerMoney.Status.valueOf(status.toUpperCase());
        }

        List<CustomerMoney> records = moneyRepository.findByFilters(tenantId, st, start, end);
        return ResponseEntity.ok(records.stream().map(this::toMoneyMap).collect(Collectors.toList()));
    }

    // =========================================================================
    // DTO MAP CONVERTERS
    // =========================================================================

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
