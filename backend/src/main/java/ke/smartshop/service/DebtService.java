package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@Transactional
public class DebtService {

    private static final Logger log = LoggerFactory.getLogger(DebtService.class);

    private final DebtorRepository debtorRepository;
    private final DebtRepository debtRepository;
    private final DebtPaymentRepository paymentRepository;
    private final DebtAuditLogRepository auditLogRepository;
    private final ProductRepository productRepository;

    public DebtService(DebtorRepository debtorRepository,
                       DebtRepository debtRepository,
                       DebtPaymentRepository paymentRepository,
                       DebtAuditLogRepository auditLogRepository,
                       ProductRepository productRepository) {
        this.debtorRepository = debtorRepository;
        this.debtRepository = debtRepository;
        this.paymentRepository = paymentRepository;
        this.auditLogRepository = auditLogRepository;
        this.productRepository = productRepository;
    }

    // =========================================================================
    // 1. DEBTOR REGISTRATION & MANAGEMENT
    // =========================================================================

    public Debtor registerDebtor(String fullName, String phone, String email, String idNumber, String address, String notes, User creator) {
        if (fullName == null || fullName.isBlank()) {
            throw new IllegalArgumentException("Debtor full name is required.");
        }
        if (phone == null || phone.isBlank()) {
            throw new IllegalArgumentException("Debtor phone number is required.");
        }

        Debtor debtor = new Debtor();
        debtor.setFullName(fullName.trim());
        debtor.setPhone(phone.trim());
        debtor.setEmail(email != null && !email.isBlank() ? email.trim() : null);
        debtor.setIdNumber(idNumber != null && !idNumber.isBlank() ? idNumber.trim() : null);
        debtor.setAddress(address != null && !address.isBlank() ? address.trim() : null);
        debtor.setNotes(notes != null && !notes.isBlank() ? notes.trim() : null);
        debtor.setIsActive(true);
        debtor.setCreatedBy(creator);
        if (creator != null && creator.getTenant() != null) {
            debtor.setTenant(creator.getTenant());
        }

        Debtor saved = debtorRepository.save(debtor);

        try {
            auditLogRepository.save(new DebtAuditLog(
                    null,
                    saved,
                    "DEBTOR_REGISTERED",
                    "Registered new debtor: " + saved.getFullName() + " (" + saved.getPhone() + ")",
                    creator
            ));
        } catch (Exception ignored) {}

        return saved;
    }

    public Debtor updateDebtor(Long id, String fullName, String phone, String email, String idNumber, String address, String notes, User modifier) {
        Debtor debtor = debtorRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Debtor not found with ID: " + id));

        if (fullName != null && !fullName.isBlank()) debtor.setFullName(fullName.trim());
        if (phone != null && !phone.isBlank()) debtor.setPhone(phone.trim());
        debtor.setEmail(email != null && !email.isBlank() ? email.trim() : null);
        debtor.setIdNumber(idNumber != null && !idNumber.isBlank() ? idNumber.trim() : null);
        debtor.setAddress(address != null && !address.isBlank() ? address.trim() : null);
        debtor.setNotes(notes != null && !notes.isBlank() ? notes.trim() : null);

        Debtor updated = debtorRepository.save(debtor);

        try {
            auditLogRepository.save(new DebtAuditLog(
                    null,
                    updated,
                    "DEBTOR_UPDATED",
                    "Updated details for debtor: " + updated.getFullName(),
                    modifier
            ));
        } catch (Exception ignored) {}

        return updated;
    }

    // =========================================================================
    // 2. RECORDING NEW DEBT
    // =========================================================================

    public Debt recordNewDebt(Long debtorId,
                              String newDebtorName,
                              String newDebtorPhone,
                              String debtType,
                              String reason,
                              BigDecimal originalAmount,
                              LocalDate debtDate,
                              LocalDate dueDate,
                              BigDecimal initialPayment,
                              String paymentMethod,
                              String paymentRef,
                              String notes,
                              Long productId,
                              User creator) {

        if (originalAmount == null || originalAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Original debt amount must be greater than zero.");
        }
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Reason for debt is mandatory.");
        }

        // Resolve or create debtor
        Debtor debtor;
        if (debtorId != null && debtorId > 0) {
            debtor = debtorRepository.findById(debtorId)
                    .orElseThrow(() -> new IllegalArgumentException("Debtor not found with ID: " + debtorId));
        } else {
            if (newDebtorName == null || newDebtorName.isBlank() || newDebtorPhone == null || newDebtorPhone.isBlank()) {
                throw new IllegalArgumentException("Debtor name and phone number are required when registering a new debtor.");
            }
            debtor = registerDebtor(newDebtorName, newDebtorPhone, null, null, null, "Created during debt recording", creator);
        }

        // Validate debt type
        String type = (debtType != null && !debtType.isBlank()) ? debtType.trim().toUpperCase() : Debt.DebtType.OTHER.name();

        Product product = null;
        if (productId != null) {
            product = productRepository.findById(productId).orElse(null);
        }

        Debt debt = new Debt();
        debt.setDebtReference(generateDebtReference());
        debt.setDebtor(debtor);
        debt.setDebtType(type);
        debt.setReason(reason.trim());
        debt.setOriginalAmount(originalAmount);
        debt.setAmountPaid(BigDecimal.ZERO);
        debt.setRemainingBalance(originalAmount);
        debt.setDebtDate(debtDate != null ? debtDate : LocalDate.now());
        debt.setDueDate(dueDate);
        debt.setNotes(notes != null ? notes.trim() : null);
        debt.setProduct(product);
        debt.setCreatedBy(creator);
        debt.recalculateStatus();

        Debt savedDebt = debtRepository.save(debt);

        auditLogRepository.save(new DebtAuditLog(
                savedDebt,
                debtor,
                "DEBT_CREATED",
                "Created debt " + savedDebt.getDebtReference() + " for KSh " + originalAmount + ". Type: " + type + ", Reason: " + reason,
                creator
        ));

        // Process initial payment if provided
        if (initialPayment != null && initialPayment.compareTo(BigDecimal.ZERO) > 0) {
            if (initialPayment.compareTo(originalAmount) > 0) {
                throw new IllegalArgumentException("Initial payment cannot exceed the original debt amount of KSh " + originalAmount);
            }
            recordPayment(savedDebt.getId(), initialPayment, paymentMethod, paymentRef, debtDate != null ? debtDate : LocalDate.now(), "Initial down payment recorded at creation", creator);
        }

        // Return refreshed debt
        return debtRepository.findById(savedDebt.getId()).orElse(savedDebt);
    }

    // =========================================================================
    // 3. PAYMENT MANAGEMENT
    // =========================================================================

    public DebtPayment recordPayment(Long debtId,
                                     BigDecimal amount,
                                     String paymentMethod,
                                     String paymentReference,
                                     LocalDate paymentDate,
                                     String notes,
                                     User receiver) {

        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Payment amount must be greater than zero.");
        }

        Debt debt = debtRepository.findById(debtId)
                .orElseThrow(() -> new IllegalArgumentException("Debt record not found with ID: " + debtId));

        if (debt.getRemainingBalance().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalStateException("This debt has already been fully paid and cleared. Outstanding balance is KSh 0.00.");
        }

        if (amount.compareTo(debt.getRemainingBalance()) > 0) {
            throw new IllegalArgumentException("Payment amount (KSh " + amount + ") exceeds remaining outstanding balance of KSh " + debt.getRemainingBalance());
        }

        BigDecimal previousBalance = debt.getRemainingBalance();
        BigDecimal newAmountPaid = debt.getAmountPaid().add(amount);
        BigDecimal newBalance = previousBalance.subtract(amount);

        debt.setAmountPaid(newAmountPaid);
        debt.setRemainingBalance(newBalance);
        debt.recalculateStatus();
        debtRepository.save(debt);

        String method = (paymentMethod != null && !paymentMethod.isBlank()) ? paymentMethod.trim().toUpperCase() : "CASH";

        DebtPayment payment = new DebtPayment();
        payment.setReceiptNo(generatePaymentReceiptNo());
        payment.setDebt(debt);
        payment.setDebtor(debt.getDebtor());
        payment.setAmount(amount);
        payment.setPaymentMethod(method);
        payment.setPaymentReference(paymentReference != null ? paymentReference.trim() : null);
        payment.setPaymentDate(paymentDate != null ? paymentDate : LocalDate.now());
        payment.setPreviousBalance(previousBalance);
        payment.setNewBalance(newBalance);
        payment.setNotes(notes != null ? notes.trim() : null);
        payment.setReceivedBy(receiver);

        DebtPayment savedPayment = paymentRepository.save(payment);

        auditLogRepository.save(new DebtAuditLog(
                debt,
                debt.getDebtor(),
                "PAYMENT_RECORDED",
                "Recorded payment of KSh " + amount + " (" + method + ") via receipt " + savedPayment.getReceiptNo() + ". Remaining: KSh " + newBalance,
                receiver
        ));

        return savedPayment;
    }

    // =========================================================================
    // 4. DEBTOR PROFILE & COMBINED ACCOUNT STATEMENT
    // =========================================================================

    @Transactional(readOnly = true)
    public Map<String, Object> getDebtorStatement(Long debtorId) {
        Debtor debtor = debtorRepository.findById(debtorId)
                .orElseThrow(() -> new IllegalArgumentException("Debtor not found with ID: " + debtorId));

        List<Debt> debts = debtRepository.findByDebtorIdOrderByCreatedAtDesc(debtorId);
        List<DebtPayment> payments = paymentRepository.findByDebtorIdOrderByPaymentDateDescCreatedAtDesc(debtorId);

        BigDecimal totalOwed = debts.stream()
                .map(Debt::getOriginalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalPaid = debts.stream()
                .map(Debt::getAmountPaid)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal currentBalance = debts.stream()
                .map(Debt::getRemainingBalance)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        long activeDebtsCount = debts.stream()
                .filter(d -> d.getRemainingBalance().compareTo(BigDecimal.ZERO) > 0)
                .count();

        long clearedDebtsCount = debts.stream()
                .filter(d -> d.getRemainingBalance().compareTo(BigDecimal.ZERO) == 0)
                .count();

        Map<String, Object> statement = new LinkedHashMap<>();
        statement.put("debtor", mapDebtor(debtor));
        statement.put("totalOwed", totalOwed);
        statement.put("totalPaid", totalPaid);
        statement.put("currentBalance", currentBalance);
        statement.put("activeDebtsCount", activeDebtsCount);
        statement.put("clearedDebtsCount", clearedDebtsCount);
        statement.put("debts", debts.stream().map(this::mapDebt).toList());
        statement.put("payments", payments.stream().map(this::mapPayment).toList());

        return statement;
    }

    // =========================================================================
    // 5. DASHBOARD & ANALYTICS
    // =========================================================================

    @Transactional(readOnly = true)
    public Map<String, Object> getDashboardAnalytics() {
        LocalDate today = LocalDate.now();

        BigDecimal totalMoneyOwed = debtRepository.getTotalOutstandingBalance();
        BigDecimal todayPayments = paymentRepository.getTodayTotalPayments(today);
        long unpaidCount = debtRepository.countByStatus(Debt.DebtStatus.UNPAID.name());
        long partiallyPaidCount = debtRepository.countByStatus(Debt.DebtStatus.PARTIALLY_PAID.name());
        long clearedCount = debtRepository.countByStatus(Debt.DebtStatus.PAID.name());
        long overdueCount = debtRepository.countByStatus(Debt.DebtStatus.OVERDUE.name());
        long activeDebtorsCount = debtRepository.countActiveDebtors();

        List<Debt> overdueDebts = debtRepository.findOverdueDebts(today);
        BigDecimal overdueTotal = overdueDebts.stream()
                .map(Debt::getRemainingBalance)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<DebtPayment> recentPayments = paymentRepository.findAllOrderByCreatedAtDesc()
                .stream().limit(10).toList();

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("totalMoneyOwed", totalMoneyOwed != null ? totalMoneyOwed : BigDecimal.ZERO);
        data.put("todayPayments", todayPayments != null ? todayPayments : BigDecimal.ZERO);
        data.put("unpaidDebtsCount", unpaidCount);
        data.put("partiallyPaidDebtsCount", partiallyPaidCount);
        data.put("clearedDebtsCount", clearedCount);
        data.put("overdueDebtsCount", overdueCount);
        data.put("overdueTotalAmount", overdueTotal);
        data.put("activeDebtorsCount", activeDebtorsCount);
        data.put("recentPayments", recentPayments.stream().map(this::mapPayment).toList());

        return data;
    }

    // =========================================================================
    // 6. HELPER MAPPERS & GENERATORS
    // =========================================================================

    private String generateDebtReference() {
        String dateStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String rand = String.format("%04d", (int)(Math.random() * 10000));
        return "DBT-" + dateStr + "-" + rand;
    }

    private String generatePaymentReceiptNo() {
        String dateStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String rand = String.format("%04d", (int)(Math.random() * 10000));
        return "DPR-" + dateStr + "-" + rand;
    }

    public Map<String, Object> mapDebtor(Debtor d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", d.getId());
        m.put("fullName", d.getFullName());
        m.put("phone", d.getPhone());
        m.put("email", d.getEmail());
        m.put("idNumber", d.getIdNumber());
        m.put("address", d.getAddress());
        m.put("notes", d.getNotes());
        m.put("isActive", d.getIsActive());
        m.put("createdAt", d.getCreatedAt() != null ? d.getCreatedAt().toString() : null);
        return m;
    }

    public Map<String, Object> mapDebt(Debt d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", d.getId());
        m.put("debtReference", d.getDebtReference() != null ? d.getDebtReference() : ("DEBT-" + d.getId()));
        m.put("debtorId", d.getDebtor() != null ? d.getDebtor().getId() : null);
        m.put("debtorName", d.getDebtor() != null ? d.getDebtor().getFullName() : "Unknown Debtor");
        m.put("debtorPhone", d.getDebtor() != null ? d.getDebtor().getPhone() : "");
        m.put("debtType", d.getDebtType());
        m.put("reason", d.getReason() != null ? d.getReason() : "");
        m.put("originalAmount", d.getOriginalAmount() != null ? d.getOriginalAmount() : BigDecimal.ZERO);
        m.put("amountPaid", d.getAmountPaid() != null ? d.getAmountPaid() : BigDecimal.ZERO);
        m.put("remainingBalance", d.getRemainingBalance() != null ? d.getRemainingBalance() : BigDecimal.ZERO);
        m.put("status", d.getStatus() != null ? d.getStatus() : "UNPAID");
        m.put("debtDate", d.getDebtDate() != null ? d.getDebtDate().toString() : null);
        m.put("dueDate", d.getDueDate() != null ? d.getDueDate().toString() : null);
        m.put("notes", d.getNotes());
        m.put("productName", d.getProduct() != null ? d.getProduct().getName() : null);
        m.put("createdBy", d.getCreatedBy() != null ? d.getCreatedBy().getFullName() : "Admin");
        m.put("createdAt", d.getCreatedAt() != null ? d.getCreatedAt().toString() : null);
        return m;
    }

    public Map<String, Object> mapPayment(DebtPayment p) {
        if (p == null) return new LinkedHashMap<>();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", p.getId());
        m.put("receiptNo", p.getReceiptNo() != null ? p.getReceiptNo() : "N/A");
        m.put("debtId", p.getDebt() != null ? p.getDebt().getId() : null);
        m.put("debtReference", p.getDebt() != null ? p.getDebt().getDebtReference() : "N/A");
        m.put("debtReason", p.getDebt() != null ? p.getDebt().getReason() : "");
        m.put("debtorId", p.getDebtor() != null ? p.getDebtor().getId() : null);
        m.put("debtorName", p.getDebtor() != null ? p.getDebtor().getFullName() : "Unknown");
        m.put("amount", p.getAmount() != null ? p.getAmount() : BigDecimal.ZERO);
        m.put("paymentMethod", p.getPaymentMethod() != null ? p.getPaymentMethod() : "CASH");
        m.put("paymentReference", p.getPaymentReference() != null ? p.getPaymentReference() : "");
        m.put("paymentDate", p.getPaymentDate() != null ? p.getPaymentDate().toString() : null);
        m.put("previousBalance", p.getPreviousBalance() != null ? p.getPreviousBalance() : BigDecimal.ZERO);
        m.put("newBalance", p.getNewBalance() != null ? p.getNewBalance() : BigDecimal.ZERO);
        m.put("notes", p.getNotes() != null ? p.getNotes() : "");
        m.put("receivedBy", p.getReceivedBy() != null ? p.getReceivedBy().getFullName() : "Staff");
        m.put("createdAt", p.getCreatedAt() != null ? p.getCreatedAt().toString() : null);
        return m;
    }
}
