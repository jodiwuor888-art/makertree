package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@Transactional
public class DebtService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final String REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final DebtorRepository debtorRepository;
    private final DebtRepository debtRepository;
    private final DebtPaymentRepository paymentRepository;
    private final DebtSettlementReceiptRepository settlementReceiptRepository;
    private final DebtAuditLogRepository auditLogRepository;
    private final ProductRepository productRepository;
    private final CustomerMoneyRepository customerMoneyRepository;
    private final CustomerMoneyService customerMoneyService;

    public DebtService(DebtorRepository debtorRepository,
                       DebtRepository debtRepository,
                       DebtPaymentRepository paymentRepository,
                       DebtSettlementReceiptRepository settlementReceiptRepository,
                       DebtAuditLogRepository auditLogRepository,
                       ProductRepository productRepository,
                       CustomerMoneyRepository customerMoneyRepository,
                       CustomerMoneyService customerMoneyService) {
        this.debtorRepository = debtorRepository;
        this.debtRepository = debtRepository;
        this.paymentRepository = paymentRepository;
        this.settlementReceiptRepository = settlementReceiptRepository;
        this.auditLogRepository = auditLogRepository;
        this.productRepository = productRepository;
        this.customerMoneyRepository = customerMoneyRepository;
        this.customerMoneyService = customerMoneyService;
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
        debtor.setCustomerReference(generateCustomerReference());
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

        auditLogRepository.save(new DebtAuditLog(
                null,
                saved,
                "DEBTOR_REGISTERED",
                "Registered new debtor: " + saved.getFullName() + " (" + saved.getPhone() + ")",
                creator
        ));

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

        auditLogRepository.save(new DebtAuditLog(
                null,
                updated,
                "DEBTOR_UPDATED",
                "Updated details for debtor: " + updated.getFullName(),
                modifier
        ));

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
    // 3B. AUTOMATIC CUSTOMER DEBT SETTLEMENT (OLDEST-FIRST) & OVERPAYMENT TRANSFER
    // =========================================================================

    @Transactional(readOnly = true)
    public Map<String, Object> previewCustomerPaymentAllocation(Long debtorId, BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Payment amount must be greater than zero.");
        }
        Debtor debtor = debtorRepository.findById(debtorId)
                .orElseThrow(() -> new IllegalArgumentException("Customer not found with ID: " + debtorId));

        List<Debt> unpaidDebts = debtRepository.findUnpaidByDebtorIdOldestFirst(debtorId);
        BigDecimal totalOutstanding = unpaidDebts.stream()
                .map(Debt::getRemainingBalance)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal remainingToAllocate = amount;
        BigDecimal totalAppliedToDebt = BigDecimal.ZERO;
        List<Map<String, Object>> allocations = new ArrayList<>();

        for (Debt d : unpaidDebts) {
            BigDecimal debtBal = d.getRemainingBalance();
            BigDecimal allocated = BigDecimal.ZERO;
            if (remainingToAllocate.compareTo(BigDecimal.ZERO) > 0) {
                allocated = remainingToAllocate.min(debtBal);
                remainingToAllocate = remainingToAllocate.subtract(allocated);
                totalAppliedToDebt = totalAppliedToDebt.add(allocated);
            }
            BigDecimal balanceAfter = debtBal.subtract(allocated);
            String action = allocated.compareTo(BigDecimal.ZERO) == 0
                    ? "UNCHANGED"
                    : (balanceAfter.compareTo(BigDecimal.ZERO) == 0 ? "CLEARED" : "PARTIAL");

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("debtId", d.getId());
            row.put("debtReference", d.getDebtReference());
            row.put("debtDate", d.getDebtDate() != null ? d.getDebtDate().toString() : null);
            row.put("dueDate", d.getDueDate() != null ? d.getDueDate().toString() : null);
            row.put("reason", d.getReason());
            row.put("currentBalance", debtBal);
            row.put("allocatedAmount", allocated);
            row.put("newBalance", balanceAfter);
            row.put("settlementAction", action);
            allocations.add(row);
        }

        BigDecimal overpayment = remainingToAllocate.max(BigDecimal.ZERO);
        BigDecimal currentHeldBalance = customerMoneyRepository.sumHeldByDebtorId(debtorId);
        if (currentHeldBalance == null) currentHeldBalance = BigDecimal.ZERO;

        Map<String, Object> preview = new LinkedHashMap<>();
        preview.put("debtorId", debtor.getId());
        preview.put("debtorName", debtor.getFullName());
        preview.put("customerReference", resolveCustomerReference(debtor));
        preview.put("paymentAmount", amount);
        preview.put("totalOutstandingDebt", totalOutstanding);
        preview.put("amountAppliedToDebt", totalAppliedToDebt);
        preview.put("overpaymentAmount", overpayment);
        preview.put("remainingDebtAfter", totalOutstanding.subtract(totalAppliedToDebt));
        preview.put("currentCustomerHeldBalance", currentHeldBalance);
        preview.put("projectedCustomerHeldBalance", currentHeldBalance.add(overpayment));
        preview.put("allocations", allocations);
        return preview;
    }

    public DebtSettlementReceipt recordCustomerPaymentAllocation(Long debtorId,
                                                                 BigDecimal amount,
                                                                 String paymentMethod,
                                                                 String externalReference,
                                                                 LocalDate paymentDate,
                                                                 String notes,
                                                                 String idempotencyKey,
                                                                 User receiver) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Payment amount must be greater than zero.");
        }

        if (idempotencyKey != null && !idempotencyKey.isBlank()) {
            Optional<DebtSettlementReceipt> existing = settlementReceiptRepository.findByIdempotencyKey(idempotencyKey.trim());
            if (existing.isPresent()) {
                return existing.get();
            }
        }

        Debtor debtor = debtorRepository.findByIdForUpdate(debtorId)
                .orElseThrow(() -> new IllegalArgumentException("Customer not found with ID: " + debtorId));

        List<Debt> unpaidDebts = debtRepository.findUnpaidByDebtorIdOldestFirstForUpdate(debtorId);
        String method = (paymentMethod != null && !paymentMethod.isBlank()) ? paymentMethod.trim().toUpperCase() : "CASH";
        LocalDate effectiveDate = paymentDate != null ? paymentDate : LocalDate.now();
        String masterRef = generatePaymentReceiptNo();

        DebtSettlementReceipt receipt = new DebtSettlementReceipt();
        receipt.setPaymentReference(masterRef);
        receipt.setDebtor(debtor);
        receipt.setTotalPaymentAmount(amount);
        receipt.setPaymentMethod(method);
        receipt.setExternalReference(externalReference != null && !externalReference.isBlank() ? externalReference.trim() : null);
        receipt.setPaymentDate(effectiveDate);
        receipt.setNotes(notes != null && !notes.isBlank() ? notes.trim() : null);
        receipt.setIdempotencyKey(idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null);
        receipt.setReceivedBy(receiver);
        receipt.setTenant(debtor.getTenant() != null ? debtor.getTenant() : (receiver != null ? receiver.getTenant() : null));
        receipt.setAmountAppliedToDebt(BigDecimal.ZERO);
        receipt.setOverpaymentAmount(BigDecimal.ZERO);
        receipt.setRemainingTotalDebt(BigDecimal.ZERO);
        DebtSettlementReceipt savedReceipt = settlementReceiptRepository.save(receipt);

        BigDecimal remainingPayment = amount;
        BigDecimal totalApplied = BigDecimal.ZERO;
        int clearedCount = 0;

        for (Debt debt : unpaidDebts) {
            if (remainingPayment.compareTo(BigDecimal.ZERO) <= 0) break;

            BigDecimal prevBalance = debt.getRemainingBalance();
            if (prevBalance.compareTo(BigDecimal.ZERO) <= 0) continue;

            BigDecimal allocated = remainingPayment.min(prevBalance);
            BigDecimal newBalance = prevBalance.subtract(allocated);

            debt.setAmountPaid(debt.getAmountPaid().add(allocated));
            debt.setRemainingBalance(newBalance);
            debt.recalculateStatus();
            debtRepository.save(debt);

            if (newBalance.compareTo(BigDecimal.ZERO) == 0) {
                clearedCount++;
            }

            DebtPayment allocation = new DebtPayment();
            allocation.setReceiptNo(masterRef + "-A" + (debt.getId()));
            allocation.setDebt(debt);
            allocation.setDebtor(debtor);
            allocation.setSettlementReceipt(savedReceipt);
            allocation.setAmount(allocated);
            allocation.setPaymentMethod(method);
            allocation.setPaymentReference(externalReference != null ? externalReference.trim() : masterRef);
            allocation.setPaymentDate(effectiveDate);
            allocation.setPreviousBalance(prevBalance);
            allocation.setNewBalance(newBalance);
            allocation.setNotes(notes != null && !notes.isBlank() ? notes.trim() : ("Auto-allocated via " + masterRef));
            allocation.setReceivedBy(receiver);
            allocation.setIsReversed(false);
            paymentRepository.save(allocation);

            auditLogRepository.save(new DebtAuditLog(
                    debt,
                    debtor,
                    newBalance.compareTo(BigDecimal.ZERO) == 0 ? "DEBT_CLEARED" : "PAYMENT_ALLOCATED",
                    "Allocated KSh " + allocated + " (" + method + ") from receipt " + masterRef
                            + ". Remaining debt balance: KSh " + newBalance,
                    receiver
            ));

            remainingPayment = remainingPayment.subtract(allocated);
            totalApplied = totalApplied.add(allocated);
        }

        BigDecimal remainingTotalDebtAfter = debtRepository.getRemainingBalanceByDebtor(debtorId);
        if (remainingTotalDebtAfter == null) remainingTotalDebtAfter = BigDecimal.ZERO;

        BigDecimal overpayment = remainingPayment.max(BigDecimal.ZERO);
        CustomerMoney transferredCredit = null;
        if (overpayment.compareTo(BigDecimal.ZERO) > 0) {
            transferredCredit = customerMoneyService.recordOverpaymentCredit(
                    debtor,
                    overpayment,
                    masterRef,
                    java.time.LocalDateTime.now(),
                    receiver,
                    savedReceipt.getTenant()
            );
            savedReceipt.setCustomerMoney(transferredCredit);
            savedReceipt.setCustomerMoneyReference(transferredCredit.getReferenceNumber());
        }

        savedReceipt.setAmountAppliedToDebt(totalApplied);
        savedReceipt.setOverpaymentAmount(overpayment);
        savedReceipt.setRemainingTotalDebt(remainingTotalDebtAfter);
        savedReceipt = settlementReceiptRepository.save(savedReceipt);

        auditLogRepository.save(new DebtAuditLog(
                null,
                debtor,
                overpayment.compareTo(BigDecimal.ZERO) > 0 ? "SETTLEMENT_WITH_OVERPAYMENT" : "SETTLEMENT_RECORDED",
                String.format("Customer payment %s: Received KSh %s via %s. Applied to debt: KSh %s (%d cleared). Overpayment to balance: KSh %s%s.",
                        masterRef, amount, method, totalApplied, clearedCount, overpayment,
                        transferredCredit != null ? " [" + transferredCredit.getReferenceNumber() + "]" : ""),
                receiver
        ));

        return savedReceipt;
    }

    public DebtSettlementReceipt reverseSettlementReceipt(Long receiptId, String reason, User admin) {
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Reversal reason is mandatory.");
        }
        DebtSettlementReceipt receipt = settlementReceiptRepository.findByIdForUpdate(receiptId)
                .orElseThrow(() -> new IllegalArgumentException("Settlement receipt not found with ID: " + receiptId));

        if (Boolean.TRUE.equals(receipt.getIsReversed())) {
            throw new IllegalStateException("This settlement receipt has already been reversed.");
        }

        Debtor debtor = debtorRepository.findByIdForUpdate(receipt.getDebtor().getId())
                .orElseThrow(() -> new IllegalArgumentException("Debtor not found."));

        // If an overpayment credit was created, cancel it first (fails safely if already collected!)
        if (receipt.getCustomerMoney() != null) {
            CustomerMoney cm = customerMoneyRepository.findByIdForUpdate(receipt.getCustomerMoney().getId()).orElse(null);
            if (cm != null && cm.getStatus() != CustomerMoney.Status.CANCELLED) {
                if (cm.getAmountCollected().compareTo(BigDecimal.ZERO) > 0) {
                    throw new IllegalStateException("Cannot reverse settlement: customer has already collected KSh "
                            + cm.getAmountCollected() + " from the overpayment credit " + cm.getReferenceNumber() + ".");
                }
                customerMoneyService.cancelRecord(
                        cm.getId(),
                        "Reversal of debt settlement " + receipt.getPaymentReference() + ": " + reason.trim(),
                        admin,
                        receipt.getTenant()
                );
            }
        }

        List<DebtPayment> allocations = paymentRepository.findBySettlementReceiptIdOrderByIdAsc(receipt.getId());
        for (DebtPayment alloc : allocations) {
            if (Boolean.TRUE.equals(alloc.getIsReversed())) continue;
            Debt debt = alloc.getDebt();
            BigDecimal restoredPaid = debt.getAmountPaid().subtract(alloc.getAmount()).max(BigDecimal.ZERO);
            BigDecimal restoredBal = debt.getRemainingBalance().add(alloc.getAmount());
            debt.setAmountPaid(restoredPaid);
            debt.setRemainingBalance(restoredBal);
            debt.recalculateStatus();
            debtRepository.save(debt);

            alloc.setIsReversed(true);
            paymentRepository.save(alloc);

            auditLogRepository.save(new DebtAuditLog(
                    debt,
                    debtor,
                    "PAYMENT_REVERSED",
                    "Reversed allocation of KSh " + alloc.getAmount() + " from receipt " + receipt.getPaymentReference()
                            + ". Reason: " + reason.trim(),
                    admin
            ));
        }

        receipt.setIsReversed(true);
        receipt.setReversalReason(reason.trim());
        receipt.setReversedBy(admin);
        receipt.setReversedAt(java.time.LocalDateTime.now());
        DebtSettlementReceipt reversed = settlementReceiptRepository.save(receipt);

        auditLogRepository.save(new DebtAuditLog(
                null,
                debtor,
                "SETTLEMENT_REVERSED",
                "Reversed settlement receipt " + receipt.getPaymentReference() + " (KSh " + receipt.getTotalPaymentAmount()
                        + "). Reason: " + reason.trim(),
                admin
        ));

        return reversed;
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
                .map(debt -> debt.getOriginalAmount())
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

        BigDecimal totalPaid = debts.stream()
                .map(debt -> debt.getAmountPaid())
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

        BigDecimal currentBalance = debts.stream()
                .map(debt -> debt.getRemainingBalance())
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

        long activeDebtsCount = debts.stream()
                .filter(d -> d.getRemainingBalance().compareTo(BigDecimal.ZERO) > 0)
                .count();

        long clearedDebtsCount = debts.stream()
                .filter(d -> d.getRemainingBalance().compareTo(BigDecimal.ZERO) == 0)
                .count();

        List<DebtSettlementReceipt> settlements = settlementReceiptRepository.findByDebtorIdOrderByCreatedAtDesc(debtorId);
        List<CustomerMoney> customerMoneyRecords = customerMoneyRepository.findByDebtorIdOrderByRecordedAtDesc(debtorId);
        BigDecimal currentCustomerHeldBalance = customerMoneyRepository.sumHeldByDebtorId(debtorId);
        if (currentCustomerHeldBalance == null) currentCustomerHeldBalance = BigDecimal.ZERO;

        BigDecimal totalOverpaymentsTransferred = settlements.stream()
                .filter(r -> !Boolean.TRUE.equals(r.getIsReversed()))
                .map(r -> r.getOverpaymentAmount() != null ? r.getOverpaymentAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, Object> statement = new LinkedHashMap<>();
        statement.put("debtor", mapDebtor(debtor));
        statement.put("totalOwed", totalOwed);
        statement.put("totalPaid", totalPaid);
        statement.put("currentBalance", currentBalance);
        statement.put("currentCustomerHeldBalance", currentCustomerHeldBalance);
        statement.put("totalOverpaymentsTransferred", totalOverpaymentsTransferred);
        statement.put("activeDebtsCount", activeDebtsCount);
        statement.put("clearedDebtsCount", clearedDebtsCount);
        statement.put("debts", debts.stream().map(this::mapDebt).toList());
        statement.put("payments", payments.stream().map(this::mapPayment).toList());
        statement.put("settlements", settlements.stream().map(this::mapSettlementReceipt).toList());
        statement.put("customerMoneyRecords", customerMoneyRecords.stream().map(this::mapCustomerMoneySummary).toList());

        return statement;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getSettlementReports(Long debtorId,
                                                    LocalDate startDate,
                                                    LocalDate endDate,
                                                    String paymentMethod,
                                                    String status,
                                                    Long tenantId,
                                                    boolean isSuperAdmin) {
        List<DebtSettlementReceipt> all = (debtorId != null && debtorId > 0)
                ? settlementReceiptRepository.findByDebtorIdOrderByCreatedAtDesc(debtorId)
                : settlementReceiptRepository.findAllOrderByCreatedAtDesc();

        List<DebtSettlementReceipt> filtered = all.stream().filter(r -> {
            if (tenantId != null && !isSuperAdmin) {
                Tenant t = r.getTenant() != null ? r.getTenant() : (r.getDebtor() != null ? r.getDebtor().getTenant() : null);
                if (t != null && !t.getId().equals(tenantId)) return false;
            }
            if (startDate != null && r.getPaymentDate() != null && r.getPaymentDate().isBefore(startDate)) return false;
            if (endDate != null && r.getPaymentDate() != null && r.getPaymentDate().isAfter(endDate)) return false;
            if (paymentMethod != null && !paymentMethod.isBlank() && !"ALL".equalsIgnoreCase(paymentMethod)) {
                if (r.getPaymentMethod() == null || !r.getPaymentMethod().equalsIgnoreCase(paymentMethod.trim())) return false;
            }
            if (status != null && !status.isBlank() && !"ALL".equalsIgnoreCase(status)) {
                String s = status.trim().toUpperCase();
                boolean rev = Boolean.TRUE.equals(r.getIsReversed());
                if ("REVERSED".equals(s) && !rev) return false;
                if ("OVERPAYMENT".equals(s) && (rev || r.getOverpaymentAmount().compareTo(BigDecimal.ZERO) <= 0)) return false;
                if ("CLEARED".equals(s) && (rev || r.getRemainingTotalDebt().compareTo(BigDecimal.ZERO) > 0)) return false;
                if ("PARTIAL".equals(s) && (rev || r.getRemainingTotalDebt().compareTo(BigDecimal.ZERO) == 0)) return false;
            }
            return true;
        }).toList();

        List<DebtSettlementReceipt> valid = filtered.stream().filter(r -> !Boolean.TRUE.equals(r.getIsReversed())).toList();
        BigDecimal totalPaymentsReceived = valid.stream()
                .map(DebtSettlementReceipt::getTotalPaymentAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalAppliedToDebts = valid.stream()
                .map(DebtSettlementReceipt::getAmountAppliedToDebt).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalOverpayments = valid.stream()
                .map(DebtSettlementReceipt::getOverpaymentAmount).reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal totalOutstandingDebt = debtRepository.getTotalOutstandingBalance();
        BigDecimal totalCustomerBalancesHeld = (tenantId != null && !isSuperAdmin)
                ? customerMoneyRepository.sumTenantMoneyHeld(tenantId)
                : customerMoneyRepository.sumAllMoneyHeld();

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("totalOutstandingDebt", totalOutstandingDebt != null ? totalOutstandingDebt : BigDecimal.ZERO);
        report.put("totalPaymentsReceived", totalPaymentsReceived);
        report.put("totalAppliedToDebts", totalAppliedToDebts);
        report.put("totalOverpaymentsTransferred", totalOverpayments);
        report.put("totalCustomerBalancesHeld", totalCustomerBalancesHeld != null ? totalCustomerBalancesHeld : BigDecimal.ZERO);
        report.put("clearedDebtsCount", debtRepository.countByStatus(Debt.DebtStatus.PAID.name()));
        report.put("partialPaymentsCount", debtRepository.countByStatus(Debt.DebtStatus.PARTIALLY_PAID.name()));
        report.put("receiptCount", filtered.size());
        report.put("settlements", filtered.stream().map(this::mapSettlementReceipt).toList());
        return report;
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
                .map(debt -> debt.getRemainingBalance())
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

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
    // 5B. TRANSACTIONAL MAPPER WRAPPERS (Clean Controller Boundaries)
    // =========================================================================

    public Map<String, Object> registerDebtorAndMap(String fullName, String phone, String email, String idNumber, String address, String notes, User creator) {
        return mapDebtor(registerDebtor(fullName, phone, email, idNumber, address, notes, creator));
    }

    public Map<String, Object> updateDebtorAndMap(Long id, String fullName, String phone, String email, String idNumber, String address, String notes, User modifier) {
        return mapDebtor(updateDebtor(id, fullName, phone, email, idNumber, address, notes, modifier));
    }

    public Map<String, Object> recordNewDebtAndMap(Long debtorId, String newDebtorName, String newDebtorPhone, String debtType,
                                                     String reason, BigDecimal originalAmount, LocalDate debtDate, LocalDate dueDate,
                                                     BigDecimal initialPayment, String paymentMethod, String paymentRef, String notes,
                                                     Long productId, User creator) {
        return mapDebt(recordNewDebt(debtorId, newDebtorName, newDebtorPhone, debtType, reason, originalAmount,
                debtDate, dueDate, initialPayment, paymentMethod, paymentRef, notes, productId, creator));
    }

    public Map<String, Object> recordPaymentAndMap(Long debtId, BigDecimal amount, String paymentMethod,
                                                   String paymentReference, LocalDate paymentDate, String notes, User receiver) {
        return mapPayment(recordPayment(debtId, amount, paymentMethod, paymentReference, paymentDate, notes, receiver));
    }

    public Map<String, Object> recordCustomerSettlementAndMap(Long debtorId, BigDecimal amount, String paymentMethod,
                                                              String externalReference, LocalDate paymentDate, String notes,
                                                              String idempotencyKey, User receiver) {
        return mapSettlementReceipt(recordCustomerPaymentAllocation(
                debtorId, amount, paymentMethod, externalReference, paymentDate, notes, idempotencyKey, receiver
        ));
    }

    public Map<String, Object> reverseSettlementAndMap(Long receiptId, String reason, User admin) {
        return mapSettlementReceipt(reverseSettlementReceipt(receiptId, reason, admin));
    }

    // =========================================================================
    // 6. HELPER MAPPERS & GENERATORS
    // =========================================================================

    private String randomRefSuffix(int length) {
        StringBuilder sb = new StringBuilder(length);
        for (int i = 0; i < length; i++) {
            sb.append(REF_CHARS.charAt(SECURE_RANDOM.nextInt(REF_CHARS.length())));
        }
        return sb.toString();
    }

    private String generateDebtReference() {
        String dateStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        return "DBT-" + dateStr + "-" + randomRefSuffix(6);
    }

    private String generatePaymentReceiptNo() {
        String dateStr = LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        return "DPR-" + dateStr + "-" + randomRefSuffix(6);
    }

    private String generateCustomerReference() {
        return "CUST-" + randomRefSuffix(6);
    }

    private String resolveCustomerReference(Debtor d) {
        if (d == null) return "CUST-0000";
        if (d.getCustomerReference() != null && !d.getCustomerReference().isBlank()) return d.getCustomerReference();
        return "CUST-" + String.format("%04d", d.getId() != null ? d.getId() : 0L);
    }

    public Map<String, Object> mapDebtor(Debtor d) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", d.getId());
        m.put("customerReference", resolveCustomerReference(d));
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
        m.put("isReversed", Boolean.TRUE.equals(p.getIsReversed()));
        m.put("settlementReceiptId", p.getSettlementReceipt() != null ? p.getSettlementReceipt().getId() : null);
        m.put("settlementPaymentReference", p.getSettlementReceipt() != null ? p.getSettlementReceipt().getPaymentReference() : null);
        m.put("receivedBy", p.getReceivedBy() != null ? p.getReceivedBy().getFullName() : "Staff");
        m.put("createdAt", p.getCreatedAt() != null ? p.getCreatedAt().toString() : null);
        return m;
    }

    public Map<String, Object> mapSettlementReceipt(DebtSettlementReceipt r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        m.put("paymentReference", r.getPaymentReference());
        m.put("debtorId", r.getDebtor() != null ? r.getDebtor().getId() : null);
        m.put("debtorName", r.getDebtor() != null ? r.getDebtor().getFullName() : "Unknown");
        m.put("debtorPhone", r.getDebtor() != null ? r.getDebtor().getPhone() : "");
        m.put("customerReference", resolveCustomerReference(r.getDebtor()));
        m.put("totalPaymentAmount", r.getTotalPaymentAmount());
        m.put("amountAppliedToDebt", r.getAmountAppliedToDebt());
        m.put("overpaymentAmount", r.getOverpaymentAmount());
        m.put("remainingTotalDebt", r.getRemainingTotalDebt());
        m.put("paymentMethod", r.getPaymentMethod());
        m.put("externalReference", r.getExternalReference());
        m.put("paymentDate", r.getPaymentDate() != null ? r.getPaymentDate().toString() : null);
        m.put("notes", r.getNotes());
        m.put("customerMoneyId", r.getCustomerMoney() != null ? r.getCustomerMoney().getId() : null);
        m.put("customerMoneyReference", r.getCustomerMoneyReference());
        m.put("isReversed", Boolean.TRUE.equals(r.getIsReversed()));
        m.put("reversalReason", r.getReversalReason());
        m.put("reversedAt", r.getReversedAt() != null ? r.getReversedAt().toString() : null);
        m.put("receivedBy", r.getReceivedBy() != null ? r.getReceivedBy().getFullName() : "Staff");
        m.put("createdAt", r.getCreatedAt() != null ? r.getCreatedAt().toString() : null);
        List<DebtPayment> allocs = paymentRepository.findBySettlementReceiptIdOrderByIdAsc(r.getId());
        m.put("allocations", allocs.stream().map(this::mapPayment).toList());
        return m;
    }

    private Map<String, Object> mapCustomerMoneySummary(CustomerMoney cm) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", cm.getId());
        m.put("referenceNumber", cm.getReferenceNumber());
        m.put("amount", cm.getAmount());
        m.put("amountCollected", cm.getAmountCollected());
        m.put("remainingBalance", cm.getRemainingBalance());
        m.put("status", cm.getStatus() != null ? cm.getStatus().name() : "UNCLAIMED");
        m.put("reason", cm.getReason());
        m.put("sourcePaymentReference", cm.getSourcePaymentReference());
        m.put("recordedAt", cm.getRecordedAt() != null ? cm.getRecordedAt().toString() : null);
        return m;
    }
}
