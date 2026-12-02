package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

@Service
@Transactional
public class CustomerMoneyService {

    private static final Logger log = LoggerFactory.getLogger(CustomerMoneyService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final CustomerMoneyRepository moneyRepository;
    private final CustomerMoneyCollectionRepository collectionRepository;
    private final CustomerMoneyAuditLogRepository auditLogRepository;

    public CustomerMoneyService(CustomerMoneyRepository moneyRepository,
                                CustomerMoneyCollectionRepository collectionRepository,
                                CustomerMoneyAuditLogRepository auditLogRepository) {
        this.moneyRepository = moneyRepository;
        this.collectionRepository = collectionRepository;
        this.auditLogRepository = auditLogRepository;
    }

    // =========================================================================
    // 1. RECORD MONEY LEFT BEHIND
    // =========================================================================

    public CustomerMoney recordMoney(String customerName,
                                     String customerPhone,
                                     BigDecimal amount,
                                     String reason,
                                     String saleReference,
                                     LocalDateTime recordedAt,
                                     User creator,
                                     Tenant tenant) {
        if (customerName == null || customerName.trim().isEmpty()) {
            throw new IllegalArgumentException("Customer name is required.");
        }
        if (customerName.trim().length() > 255) {
            throw new IllegalArgumentException("Customer name must not exceed 255 characters.");
        }
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount left behind must be greater than zero.");
        }
        if (reason == null || reason.trim().isEmpty()) {
            throw new IllegalArgumentException("Reason or description is required.");
        }
        if (saleReference != null && saleReference.trim().length() > 100) {
            throw new IllegalArgumentException("Related sale reference must not exceed 100 characters.");
        }

        CustomerMoney cm = new CustomerMoney();
        cm.setReferenceNumber(generateUniqueMoneyReference());
        cm.setCustomerName(customerName.trim());
        cm.setCustomerPhone(customerPhone != null && !customerPhone.isBlank() ? customerPhone.trim() : null);
        cm.setAmount(amount);
        cm.setAmountCollected(BigDecimal.ZERO);
        cm.setRemainingBalance(amount);
        cm.setStatus(CustomerMoney.Status.UNCLAIMED);
        cm.setReason(reason.trim());
        cm.setSaleReference(saleReference != null && !saleReference.isBlank() ? saleReference.trim() : null);
        cm.setRecordedAt(recordedAt != null ? recordedAt : LocalDateTime.now());
        cm.setCreatedBy(creator);
        cm.setTenant(tenant);

        CustomerMoney saved = moneyRepository.save(cm);

        createAuditLog(saved, "RECORDED",
                "Recorded money left behind: KSh " + amount + " for " + customerName.trim()
                        + (cm.getSaleReference() != null ? " (Sale Ref: " + cm.getSaleReference() + ")" : "")
                        + ". Reason: " + reason.trim(),
                creator, tenant, null, amount);

        log.info("Recorded Customer Money {} for customer {} amount KSh {}", saved.getReferenceNumber(), customerName.trim(), amount);
        return saved;
    }

    /**
     * Automatically transfers a debt overpayment into Customer Money Left Behind / Customer Balance
     * within the same database transaction as the debt settlement.
     */
    public CustomerMoney recordOverpaymentCredit(Debtor debtor,
                                                 BigDecimal overpaymentAmount,
                                                 String paymentReference,
                                                 LocalDateTime recordedAt,
                                                 User creator,
                                                 Tenant tenant) {
        if (debtor == null) {
            throw new IllegalArgumentException("Debtor account is required for overpayment transfer.");
        }
        if (overpaymentAmount == null || overpaymentAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Overpayment amount must be greater than zero.");
        }

        CustomerMoney cm = new CustomerMoney();
        cm.setReferenceNumber(generateUniqueMoneyReference());
        cm.setCustomerName(debtor.getFullName());
        cm.setCustomerPhone(debtor.getPhone());
        cm.setDebtor(debtor);
        cm.setSourcePaymentReference(paymentReference);
        cm.setAmount(overpaymentAmount);
        cm.setAmountCollected(BigDecimal.ZERO);
        cm.setRemainingBalance(overpaymentAmount);
        cm.setStatus(CustomerMoney.Status.UNCLAIMED);
        cm.setReason("Overpayment balance credit from debt settlement (" + paymentReference + ")");
        cm.setSaleReference(paymentReference);
        cm.setRecordedAt(recordedAt != null ? recordedAt : LocalDateTime.now());
        cm.setCreatedBy(creator);
        cm.setTenant(tenant != null ? tenant : debtor.getTenant());

        CustomerMoney saved = moneyRepository.save(cm);

        createAuditLog(saved, "OVERPAYMENT_TRANSFERRED",
                "Automatic overpayment credit of KSh " + overpaymentAmount + " transferred from debt settlement "
                        + paymentReference + " for customer " + debtor.getFullName(),
                creator, saved.getTenant(), BigDecimal.ZERO, overpaymentAmount);

        log.info("Transferred debt overpayment KSh {} from {} to Customer Money {}", overpaymentAmount, paymentReference, saved.getReferenceNumber());
        return saved;
    }

    // =========================================================================
    // 2. EDIT RECORD (AUTHORIZED METADATA UPDATE WITH AUDIT LOG)
    // =========================================================================

    public CustomerMoney editRecord(Long moneyId,
                                    String customerName,
                                    String customerPhone,
                                    BigDecimal newAmount,
                                    String reason,
                                    String saleReference,
                                    User editor,
                                    Tenant tenant) {
        CustomerMoney cm = moneyRepository.findByIdForUpdate(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Customer money record not found with ID: " + moneyId));

        if (cm.getStatus() == CustomerMoney.Status.CANCELLED) {
            throw new IllegalStateException("Cannot edit a CANCELLED record.");
        }

        List<String> changes = new ArrayList<>();
        BigDecimal prevBal = cm.getRemainingBalance();

        if (customerName != null && !customerName.trim().isEmpty() && !customerName.trim().equals(cm.getCustomerName())) {
            changes.add("Customer Name: '" + cm.getCustomerName() + "' -> '" + customerName.trim() + "'");
            cm.setCustomerName(customerName.trim());
        }

        String normalizedPhone = (customerPhone != null && !customerPhone.isBlank()) ? customerPhone.trim() : null;
        if (!Objects.equals(normalizedPhone, cm.getCustomerPhone())) {
            changes.add("Phone: '" + (cm.getCustomerPhone() != null ? cm.getCustomerPhone() : "none") + "' -> '" + (normalizedPhone != null ? normalizedPhone : "none") + "'");
            cm.setCustomerPhone(normalizedPhone);
        }

        if (reason != null && !reason.trim().isEmpty() && !reason.trim().equals(cm.getReason())) {
            changes.add("Reason updated");
            cm.setReason(reason.trim());
        }

        String normalizedSaleRef = (saleReference != null && !saleReference.isBlank()) ? saleReference.trim() : null;
        if (!Objects.equals(normalizedSaleRef, cm.getSaleReference())) {
            changes.add("Sale Ref: '" + (cm.getSaleReference() != null ? cm.getSaleReference() : "none") + "' -> '" + (normalizedSaleRef != null ? normalizedSaleRef : "none") + "'");
            cm.setSaleReference(normalizedSaleRef);
        }

        if (newAmount != null && newAmount.compareTo(cm.getAmount()) != 0) {
            if (cm.getStatus() != CustomerMoney.Status.UNCLAIMED || cm.getAmountCollected().compareTo(BigDecimal.ZERO) > 0) {
                throw new IllegalStateException("Original amount cannot be changed after partial or full collection has occurred.");
            }
            if (newAmount.compareTo(BigDecimal.ZERO) <= 0) {
                throw new IllegalArgumentException("Amount must be greater than zero.");
            }
            changes.add("Original Amount: KSh " + cm.getAmount() + " -> KSh " + newAmount);
            cm.setAmount(newAmount);
            cm.setRemainingBalance(newAmount);
        }

        if (changes.isEmpty()) {
            throw new IllegalArgumentException("No valid changes detected.");
        }

        cm.setUpdatedAt(LocalDateTime.now());
        CustomerMoney saved = moneyRepository.save(cm);

        createAuditLog(saved, "EDITED",
                "Updated record details: " + String.join("; ", changes),
                editor, tenant != null ? tenant : saved.getTenant(), prevBal, saved.getRemainingBalance());

        return saved;
    }

    // =========================================================================
    // 3. MONEY COLLECTION (PARTIAL OR FULL, LOCKED & IDEMPOTENT)
    // =========================================================================

    public CustomerMoneyCollection collectMoney(Long moneyId,
                                                BigDecimal collectionAmount,
                                                String paymentMethod,
                                                String recipientName,
                                                String recipientPhone,
                                                String notes,
                                                String idempotencyKey,
                                                User cashier,
                                                Tenant tenant) {
        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            Optional<CustomerMoneyCollection> existing = collectionRepository.findByIdempotencyKey(idempotencyKey.trim());
            if (existing.isPresent()) {
                throw new IllegalStateException("Duplicate collection prevented. Transaction already processed with receipt "
                        + existing.get().getReceiptNumber() + ".");
            }
        }

        // Pessimistic DB row lock ensures concurrent collection attempts serialize cleanly
        CustomerMoney cm = moneyRepository.findByIdForUpdate(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Customer money record not found with ID: " + moneyId));

        if (cm.getStatus() == CustomerMoney.Status.CANCELLED) {
            throw new IllegalStateException("Cannot collect funds from a CANCELLED record.");
        }
        if (cm.getStatus() == CustomerMoney.Status.COLLECTED || cm.getRemainingBalance().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalStateException("This money record has already been fully collected.");
        }
        if (collectionAmount == null || collectionAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Collection amount must be greater than zero.");
        }
        if (collectionAmount.compareTo(cm.getRemainingBalance()) > 0) {
            throw new IllegalArgumentException("Collection amount (KSh " + collectionAmount +
                    ") exceeds remaining balance (KSh " + cm.getRemainingBalance() + ").");
        }

        String method = (paymentMethod != null && !paymentMethod.isBlank()) ? paymentMethod.toUpperCase().trim() : "CASH";
        if (!List.of("CASH", "MPESA", "BANK_TRANSFER", "OTHER").contains(method)) {
            throw new IllegalArgumentException("Unsupported payment method: " + method);
        }

        BigDecimal prevBalance = cm.getRemainingBalance();
        BigDecimal newRemaining = prevBalance.subtract(collectionAmount);
        BigDecimal newCollected = cm.getAmountCollected().add(collectionAmount);

        cm.setAmountCollected(newCollected);
        cm.setRemainingBalance(newRemaining);

        boolean isFullCollection = (newRemaining.compareTo(BigDecimal.ZERO) == 0);
        cm.setStatus(isFullCollection ? CustomerMoney.Status.COLLECTED : CustomerMoney.Status.PARTIALLY_COLLECTED);
        cm.setUpdatedAt(LocalDateTime.now());
        moneyRepository.save(cm);

        CustomerMoneyCollection collection = new CustomerMoneyCollection();
        collection.setReceiptNumber(generateUniqueReceiptNumber());
        collection.setCustomerMoney(cm);
        collection.setAmountCollected(collectionAmount);
        collection.setPreviousBalance(prevBalance);
        collection.setRemainingBalance(newRemaining);
        collection.setCollectionDate(LocalDateTime.now());
        collection.setPaymentMethod(method);
        collection.setRecipientName(recipientName != null && !recipientName.isBlank() ? recipientName.trim() : cm.getCustomerName());
        collection.setRecipientPhone(recipientPhone != null && !recipientPhone.isBlank() ? recipientPhone.trim() : cm.getCustomerPhone());
        collection.setReleasedBy(cashier);
        collection.setNotes(notes != null && !notes.isBlank() ? notes.trim() : null);
        collection.setIdempotencyKey(idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null);
        collection.setTenant(tenant != null ? tenant : cm.getTenant());

        CustomerMoneyCollection savedCollection = collectionRepository.save(collection);

        String action = isFullCollection ? "COLLECTED" : "PARTIALLY_COLLECTED";
        String desc = String.format("Released KSh %s via %s to %s. Previous balance: KSh %s. Remaining balance: KSh %s. Receipt: %s",
                collectionAmount, method, collection.getRecipientName(), prevBalance, newRemaining, savedCollection.getReceiptNumber());
        createAuditLog(cm, action, desc, cashier, collection.getTenant(), prevBalance, newRemaining);

        log.info("Processed Customer Money Collection {}: KSh {} for record {}",
                savedCollection.getReceiptNumber(), collectionAmount, cm.getReferenceNumber());
        return savedCollection;
    }

    // =========================================================================
    // 4. CANCEL RECORD
    // =========================================================================

    public CustomerMoney cancelRecord(Long moneyId, String reason, User adminUser, Tenant tenant) {
        CustomerMoney cm = moneyRepository.findByIdForUpdate(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Customer money record not found with ID: " + moneyId));

        if (cm.getStatus() == CustomerMoney.Status.CANCELLED) {
            throw new IllegalStateException("Record is already cancelled.");
        }
        if (cm.getAmountCollected().compareTo(BigDecimal.ZERO) > 0) {
            throw new IllegalStateException("Cannot cancel a record where money has already been partially or fully collected.");
        }
        if (reason == null || reason.trim().isEmpty()) {
            throw new IllegalArgumentException("Cancellation reason is required.");
        }

        BigDecimal prevBal = cm.getRemainingBalance();
        cm.setStatus(CustomerMoney.Status.CANCELLED);
        cm.setCancellationReason(reason.trim());
        cm.setCancelledBy(adminUser);
        cm.setCancelledAt(LocalDateTime.now());
        cm.setRemainingBalance(BigDecimal.ZERO);
        cm.setUpdatedAt(LocalDateTime.now());

        CustomerMoney saved = moneyRepository.save(cm);

        createAuditLog(cm, "CANCELLED", "Cancelled customer money record: " + reason.trim(),
                adminUser, tenant != null ? tenant : cm.getTenant(), prevBal, BigDecimal.ZERO);
        return saved;
    }

    // =========================================================================
    // 5. DASHBOARD & ANALYTICS
    // =========================================================================

    @Transactional(readOnly = true)
    public Map<String, Object> getDashboardAnalytics(Long tenantId) {
        BigDecimal totalMoneyHeld = (tenantId != null)
                ? moneyRepository.sumTenantMoneyHeld(tenantId)
                : moneyRepository.sumAllMoneyHeld();
        if (totalMoneyHeld == null) totalMoneyHeld = BigDecimal.ZERO;

        long unclaimedCount = (tenantId != null)
                ? moneyRepository.countTenantByStatus(tenantId, CustomerMoney.Status.UNCLAIMED)
                : moneyRepository.countAllByStatus(CustomerMoney.Status.UNCLAIMED);

        long partiallyCollectedCount = (tenantId != null)
                ? moneyRepository.countTenantByStatus(tenantId, CustomerMoney.Status.PARTIALLY_COLLECTED)
                : moneyRepository.countAllByStatus(CustomerMoney.Status.PARTIALLY_COLLECTED);

        long collectedCount = (tenantId != null)
                ? moneyRepository.countTenantByStatus(tenantId, CustomerMoney.Status.COLLECTED)
                : moneyRepository.countAllByStatus(CustomerMoney.Status.COLLECTED);

        LocalDateTime startOfToday = LocalDate.now().atStartOfDay();
        LocalDateTime endOfToday = LocalDate.now().atTime(LocalTime.MAX);
        BigDecimal todayCollected = (tenantId != null)
                ? collectionRepository.sumTenantAmountCollectedBetween(tenantId, startOfToday, endOfToday)
                : collectionRepository.sumAllAmountCollectedBetween(startOfToday, endOfToday);
        if (todayCollected == null) todayCollected = BigDecimal.ZERO;

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalMoneyHeld", totalMoneyHeld);
        stats.put("unclaimedCount", unclaimedCount);
        stats.put("partiallyCollectedCount", partiallyCollectedCount);
        stats.put("collectedCount", collectedCount);
        stats.put("totalCollectedToday", todayCollected);
        stats.put("totalAwaitingCollection", totalMoneyHeld);

        return stats;
    }

    // =========================================================================
    // 6. QUERY, SEARCH & REPORTS
    // =========================================================================

    @Transactional(readOnly = true)
    public List<CustomerMoney> searchRecords(Long tenantId, String query, String statusStr) {
        List<CustomerMoney> base;
        if (statusStr != null && !statusStr.isBlank() && !statusStr.equalsIgnoreCase("ALL")) {
            CustomerMoney.Status targetStatus = CustomerMoney.Status.valueOf(statusStr.toUpperCase());
            base = (tenantId != null)
                    ? moneyRepository.findByTenantIdAndStatusOrderByRecordedAtDesc(tenantId, targetStatus)
                    : moneyRepository.findByStatusOrderByRecordedAtDesc(targetStatus);
        } else {
            base = (tenantId != null)
                    ? moneyRepository.findByTenantIdOrderByRecordedAtDesc(tenantId)
                    : moneyRepository.findAllByOrderByRecordedAtDesc();
        }

        if (query != null && !query.trim().isEmpty()) {
            String q = query.trim().toLowerCase();
            return base.stream().filter(cm ->
                    (cm.getCustomerName() != null && cm.getCustomerName().toLowerCase().contains(q))
                    || (cm.getReferenceNumber() != null && cm.getReferenceNumber().toLowerCase().contains(q))
                    || (cm.getCustomerPhone() != null && cm.getCustomerPhone().toLowerCase().contains(q))
                    || (cm.getSaleReference() != null && cm.getSaleReference().toLowerCase().contains(q))
            ).collect(Collectors.toList());
        }

        return base;
    }

    @Transactional(readOnly = true)
    public List<CustomerMoney> getReportRecords(Long tenantId,
                                                LocalDateTime start,
                                                LocalDateTime end,
                                                String customerQuery,
                                                String staffQuery,
                                                String statusStr) {
        List<CustomerMoney> base = (tenantId != null)
                ? moneyRepository.findByTenantIdAndRecordedAtBetweenOrderByRecordedAtDesc(tenantId, start, end)
                : moneyRepository.findByRecordedAtBetweenOrderByRecordedAtDesc(start, end);

        CustomerMoney.Status targetStatus = null;
        if (statusStr != null && !statusStr.isBlank() && !statusStr.equalsIgnoreCase("ALL")) {
            targetStatus = CustomerMoney.Status.valueOf(statusStr.toUpperCase());
        }

        final CustomerMoney.Status statusFilter = targetStatus;
        final String custQ = (customerQuery != null && !customerQuery.isBlank()) ? customerQuery.trim().toLowerCase() : null;
        final String stfQ = (staffQuery != null && !staffQuery.isBlank() && !staffQuery.equalsIgnoreCase("ALL")) ? staffQuery.trim().toLowerCase() : null;

        return base.stream().filter(cm -> {
            if (statusFilter != null && cm.getStatus() != statusFilter) {
                return false;
            }
            if (custQ != null) {
                boolean matchesName = cm.getCustomerName() != null && cm.getCustomerName().toLowerCase().contains(custQ);
                boolean matchesPhone = cm.getCustomerPhone() != null && cm.getCustomerPhone().toLowerCase().contains(custQ);
                boolean matchesRef = cm.getReferenceNumber() != null && cm.getReferenceNumber().toLowerCase().contains(custQ);
                if (!matchesName && !matchesPhone && !matchesRef) return false;
            }
            if (stfQ != null) {
                String staffFull = cm.getCreatedBy() != null && cm.getCreatedBy().getFullName() != null
                        ? cm.getCreatedBy().getFullName().toLowerCase() : "";
                String staffUser = cm.getCreatedBy() != null && cm.getCreatedBy().getUsername() != null
                        ? cm.getCreatedBy().getUsername().toLowerCase() : "";
                if (!staffFull.contains(stfQ) && !staffUser.contains(stfQ)) return false;
            }
            return true;
        }).collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<CustomerMoneyCollection> getAllCollections(Long tenantId,
                                                           LocalDateTime start,
                                                           LocalDateTime end,
                                                           String customerQuery,
                                                           String staffQuery) {
        List<CustomerMoneyCollection> base;
        if (start != null && end != null) {
            base = (tenantId != null)
                    ? collectionRepository.findByTenantIdAndCollectionDateBetweenOrderByCollectionDateDesc(tenantId, start, end)
                    : collectionRepository.findByCollectionDateBetweenOrderByCollectionDateDesc(start, end);
        } else {
            base = (tenantId != null)
                    ? collectionRepository.findByTenantIdOrderByCollectionDateDesc(tenantId)
                    : collectionRepository.findAllByOrderByCollectionDateDesc();
        }

        final String custQ = (customerQuery != null && !customerQuery.isBlank()) ? customerQuery.trim().toLowerCase() : null;
        final String stfQ = (staffQuery != null && !staffQuery.isBlank() && !staffQuery.equalsIgnoreCase("ALL")) ? staffQuery.trim().toLowerCase() : null;

        return base.stream().filter(col -> {
            if (custQ != null) {
                String custName = col.getCustomerMoney() != null && col.getCustomerMoney().getCustomerName() != null
                        ? col.getCustomerMoney().getCustomerName().toLowerCase() : "";
                String recName = col.getRecipientName() != null ? col.getRecipientName().toLowerCase() : "";
                String moneyRef = col.getCustomerMoney() != null && col.getCustomerMoney().getReferenceNumber() != null
                        ? col.getCustomerMoney().getReferenceNumber().toLowerCase() : "";
                String receipt = col.getReceiptNumber() != null ? col.getReceiptNumber().toLowerCase() : "";
                if (!custName.contains(custQ) && !recName.contains(custQ) && !moneyRef.contains(custQ) && !receipt.contains(custQ)) {
                    return false;
                }
            }
            if (stfQ != null) {
                String relFull = col.getReleasedBy() != null && col.getReleasedBy().getFullName() != null
                        ? col.getReleasedBy().getFullName().toLowerCase() : "";
                String relUser = col.getReleasedBy() != null && col.getReleasedBy().getUsername() != null
                        ? col.getReleasedBy().getUsername().toLowerCase() : "";
                if (!relFull.contains(stfQ) && !relUser.contains(stfQ)) return false;
            }
            return true;
        }).collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<CustomerMoneyCollection> getCollectionsForRecord(Long moneyId) {
        CustomerMoney cm = moneyRepository.findById(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Record not found"));
        return collectionRepository.findByCustomerMoneyOrderByCollectionDateDesc(cm);
    }

    @Transactional(readOnly = true)
    public List<CustomerMoneyAuditLog> getAuditLogsForRecord(Long moneyId) {
        CustomerMoney cm = moneyRepository.findById(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Record not found"));
        return auditLogRepository.findByCustomerMoneyOrderByPerformedAtDesc(cm);
    }

    // =========================================================================
    // 7. HELPER METHODS
    // =========================================================================

    private void createAuditLog(CustomerMoney cm, String action, String description,
                                User user, Tenant tenant, BigDecimal prevBal, BigDecimal newBal) {
        CustomerMoneyAuditLog logEntry = new CustomerMoneyAuditLog();
        logEntry.setCustomerMoney(cm);
        logEntry.setAction(action);
        logEntry.setDescription(description);
        logEntry.setPerformedBy(user);
        logEntry.setPerformedAt(LocalDateTime.now());
        logEntry.setPreviousBalance(prevBal);
        logEntry.setNewBalance(newBal);
        logEntry.setTenant(tenant);
        auditLogRepository.save(logEntry);
    }

    private String generateUniqueMoneyReference() {
        String datePart = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        for (int attempt = 0; attempt < 10; attempt++) {
            String randPart = String.format("%04d", SECURE_RANDOM.nextInt(10000));
            String candidate = "CML-" + datePart + "-" + randPart;
            if (!moneyRepository.existsByReferenceNumber(candidate)) {
                return candidate;
            }
        }
        return "CML-" + datePart + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
    }

    private String generateUniqueReceiptNumber() {
        String datePart = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        for (int attempt = 0; attempt < 10; attempt++) {
            String randPart = String.format("%04d", SECURE_RANDOM.nextInt(10000));
            String candidate = "CMC-" + datePart + "-" + randPart;
            if (!collectionRepository.existsByReceiptNumber(candidate)) {
                return candidate;
            }
        }
        return "CMC-" + datePart + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
    }
}
