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
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@Transactional
public class CustomerMoneyService {

    private static final Logger log = LoggerFactory.getLogger(CustomerMoneyService.class);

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
                                     User creator,
                                     Tenant tenant) {
        if (customerName == null || customerName.trim().isEmpty()) {
            throw new IllegalArgumentException("Customer name is required.");
        }
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount left behind must be greater than zero.");
        }
        if (reason == null || reason.trim().isEmpty()) {
            throw new IllegalArgumentException("Reason or description is required.");
        }

        CustomerMoney cm = new CustomerMoney();
        cm.setReferenceNumber(generateMoneyReference());
        cm.setCustomerName(customerName.trim());
        cm.setCustomerPhone(customerPhone != null && !customerPhone.isBlank() ? customerPhone.trim() : null);
        cm.setAmount(amount);
        cm.setAmountCollected(BigDecimal.ZERO);
        cm.setRemainingBalance(amount);
        cm.setStatus(CustomerMoney.Status.UNCLAIMED);
        cm.setReason(reason.trim());
        cm.setSaleReference(saleReference != null && !saleReference.isBlank() ? saleReference.trim() : null);
        cm.setRecordedAt(LocalDateTime.now());
        cm.setCreatedBy(creator);
        cm.setTenant(tenant);

        CustomerMoney saved = moneyRepository.save(cm);

        // Record Audit Log
        createAuditLog(saved, "RECORDED",
                "Recorded money left behind: KSh " + amount + " by " + customerName + ". Reason: " + reason,
                creator, tenant, null, amount);

        log.info("Recorded Customer Money {} for customer {} amount KSh {}", saved.getReferenceNumber(), customerName, amount);
        return saved;
    }

    // =========================================================================
    // 2. MONEY COLLECTION (PARTIAL OR FULL)
    // =========================================================================

    public CustomerMoneyCollection collectMoney(Long moneyId,
                                                BigDecimal collectionAmount,
                                                String paymentMethod,
                                                String recipientName,
                                                String recipientPhone,
                                                String notes,
                                                User cashier,
                                                Tenant tenant) {
        CustomerMoney cm = moneyRepository.findById(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Customer money record not found with ID: " + moneyId));

        if (cm.getStatus() == CustomerMoney.Status.CANCELLED) {
            throw new IllegalStateException("Cannot collect funds from a CANCELLED record.");
        }
        if (cm.getStatus() == CustomerMoney.Status.COLLECTED) {
            throw new IllegalStateException("This money record has already been fully collected.");
        }
        if (collectionAmount == null || collectionAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Collection amount must be greater than zero.");
        }
        if (collectionAmount.compareTo(cm.getRemainingBalance()) > 0) {
            throw new IllegalArgumentException("Collection amount (KSh " + collectionAmount +
                    ") exceeds remaining balance (KSh " + cm.getRemainingBalance() + ").");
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

        // Create Collection Payout Record
        CustomerMoneyCollection collection = new CustomerMoneyCollection();
        collection.setReceiptNumber(generateCollectionReceiptNumber());
        collection.setCustomerMoney(cm);
        collection.setAmountCollected(collectionAmount);
        collection.setPreviousBalance(prevBalance);
        collection.setRemainingBalance(newRemaining);
        collection.setCollectionDate(LocalDateTime.now());
        collection.setPaymentMethod(paymentMethod != null && !paymentMethod.isBlank() ? paymentMethod.toUpperCase().trim() : "CASH");
        collection.setRecipientName(recipientName != null && !recipientName.isBlank() ? recipientName.trim() : cm.getCustomerName());
        collection.setRecipientPhone(recipientPhone != null && !recipientPhone.isBlank() ? recipientPhone.trim() : cm.getCustomerPhone());
        collection.setReleasedBy(cashier);
        collection.setNotes(notes != null && !notes.isBlank() ? notes.trim() : null);
        collection.setTenant(tenant != null ? tenant : cm.getTenant());

        CustomerMoneyCollection savedCollection = collectionRepository.save(collection);

        // Record Audit Trail
        String action = isFullCollection ? "COLLECTED" : "PARTIALLY_COLLECTED";
        String desc = String.format("Released KSh %s via %s to %s. Remaining balance: KSh %s. Receipt: %s",
                collectionAmount, collection.getPaymentMethod(), collection.getRecipientName(), newRemaining, collection.getReceiptNumber());
        createAuditLog(cm, action, desc, cashier, tenant, prevBalance, newRemaining);

        log.info("Processed Customer Money Collection {}: KSh {} for record {}",
                savedCollection.getReceiptNumber(), collectionAmount, cm.getReferenceNumber());
        return savedCollection;
    }

    // =========================================================================
    // 3. CANCEL RECORD
    // =========================================================================

    public CustomerMoney cancelRecord(Long moneyId, String reason, User adminUser, Tenant tenant) {
        CustomerMoney cm = moneyRepository.findById(moneyId)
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

        createAuditLog(cm, "CANCELLED", "Cancelled customer money record: " + reason, adminUser, tenant, prevBal, BigDecimal.ZERO);
        return saved;
    }

    // =========================================================================
    // 4. DASHBOARD & ANALYTICS
    // =========================================================================

    public Map<String, Object> getDashboardAnalytics(Long tenantId) {
        BigDecimal totalMoneyHeld = moneyRepository.sumTotalMoneyHeld(tenantId);
        if (totalMoneyHeld == null) totalMoneyHeld = BigDecimal.ZERO;

        long unclaimedCount = moneyRepository.countUnclaimed(tenantId);
        long partiallyCollectedCount = moneyRepository.countPartiallyCollected(tenantId);
        long collectedCount = moneyRepository.countCollected(tenantId);

        LocalDateTime startOfToday = LocalDate.now().atStartOfDay();
        LocalDateTime endOfToday = LocalDate.now().atTime(LocalTime.MAX);
        BigDecimal todayCollected = collectionRepository.sumAmountCollectedBetween(tenantId, startOfToday, endOfToday);
        if (todayCollected == null) todayCollected = BigDecimal.ZERO;

        Map<String, Object> stats = new HashMap<>();
        stats.put("totalMoneyHeld", totalMoneyHeld);
        stats.put("unclaimedCount", unclaimedCount);
        stats.put("partiallyCollectedCount", partiallyCollectedCount);
        stats.put("collectedCount", collectedCount);
        stats.put("totalCollectedToday", todayCollected);
        stats.put("totalAwaitingCollection", totalMoneyHeld);

        return stats;
    }

    // =========================================================================
    // 5. QUERY & SEARCH
    // =========================================================================

    public List<CustomerMoney> searchRecords(Long tenantId, String query, String statusStr) {
        if (query != null && !query.trim().isEmpty()) {
            List<CustomerMoney> results = moneyRepository.searchRecords(tenantId, query.trim());
            if (statusStr != null && !statusStr.isBlank() && !statusStr.equalsIgnoreCase("ALL")) {
                CustomerMoney.Status targetStatus = CustomerMoney.Status.valueOf(statusStr.toUpperCase());
                results.removeIf(r -> r.getStatus() != targetStatus);
            }
            return results;
        }

        if (statusStr != null && !statusStr.isBlank() && !statusStr.equalsIgnoreCase("ALL")) {
            CustomerMoney.Status targetStatus = CustomerMoney.Status.valueOf(statusStr.toUpperCase());
            return moneyRepository.findByTenantAndStatus(tenantId, targetStatus);
        }

        return moneyRepository.findByTenantOrderDesc(tenantId);
    }

    public List<CustomerMoneyCollection> getCollectionsForRecord(Long moneyId) {
        CustomerMoney cm = moneyRepository.findById(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Record not found"));
        return collectionRepository.findByCustomerMoneyOrderByCollectionDateDesc(cm);
    }

    public List<CustomerMoneyAuditLog> getAuditLogsForRecord(Long moneyId) {
        CustomerMoney cm = moneyRepository.findById(moneyId)
                .orElseThrow(() -> new IllegalArgumentException("Record not found"));
        return auditLogRepository.findByCustomerMoneyOrderByPerformedAtDesc(cm);
    }

    // =========================================================================
    // 6. HELPER METHODS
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

    private String generateMoneyReference() {
        String datePart = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String randPart = String.format("%04d", new Random().nextInt(10000));
        return "CML-" + datePart + "-" + randPart;
    }

    private String generateCollectionReceiptNumber() {
        String datePart = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String randPart = String.format("%04d", new Random().nextInt(10000));
        return "CMC-" + datePart + "-" + randPart;
    }
}
