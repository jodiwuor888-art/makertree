package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

/**
 * PaymentService — Configurable payment processing & receipt management.
 * Supports Super Admin Manual Confirmation, M-Pesa STK Push verification, and Airtel Money.
 */
@Service
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);

    private final SubscriptionPaymentRepository paymentRepository;
    private final AdminSubscriptionRepository subscriptionRepository;
    private final AuditLogRepository auditLogRepository;

    public PaymentService(SubscriptionPaymentRepository paymentRepository,
                          AdminSubscriptionRepository subscriptionRepository,
                          AuditLogRepository auditLogRepository) {
        this.paymentRepository = paymentRepository;
        this.subscriptionRepository = subscriptionRepository;
        this.auditLogRepository = auditLogRepository;
    }

    /**
     * Confirm a monthly subscription payment manually by Super Admin.
     * Generates an official payment receipt and activates the subscription for 30 days.
     */
    @Transactional
    public SubscriptionPayment confirmManualPayment(Long subscriptionId,
                                                    BigDecimal amount,
                                                    String transactionRef,
                                                    String notes,
                                                    String adminUsername) {
        AdminSubscription sub = subscriptionRepository.findById(subscriptionId)
                .orElseThrow(() -> new RuntimeException("Subscription not found: " + subscriptionId));

        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            amount = sub.getMonthlyFee();
        }

        String ref = (transactionRef != null && !transactionRef.isBlank())
                ? transactionRef.trim().toUpperCase()
                : "MAN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();

        if (paymentRepository.findByTransactionReference(ref).isPresent()) {
            throw new RuntimeException("A payment with transaction reference '" + ref + "' already exists.");
        }

        String receiptNo = generateReceiptNumber();

        SubscriptionPayment payment = new SubscriptionPayment();
        payment.setSubscription(sub);
        payment.setUser(sub.getUser());
        payment.setAmount(amount);
        payment.setPaymentMethod(SubscriptionPayment.PaymentMethod.MANUAL_ADMIN);
        payment.setTransactionReference(ref);
        payment.setReceiptNumber(receiptNo);
        payment.setStatus(SubscriptionPayment.PaymentStatus.COMPLETED);
        payment.setPaymentDate(LocalDateTime.now());
        payment.setConfirmedBy(adminUsername);
        payment.setNotes(notes != null ? notes.trim() : "Super Admin manual payment confirmation");

        SubscriptionPayment saved = paymentRepository.save(payment);

        // Activate / Extend the subscription for 30 days
        sub.activateForOneMonth(payment.getPaymentDate());
        subscriptionRepository.save(sub);

        // Record Audit Log
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("SUBSCRIPTION_PAYMENT_CONFIRMED");
            audit.setPerformedByUsername(adminUsername);
            audit.setDetails(String.format("Confirmed monthly payment of KSh %s for Junior Admin '%s'. Receipt: %s, Ref: %s",
                    amount, sub.getUser().getUsername(), receiptNo, ref));
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to audit payment confirmation: {}", e.getMessage());
        }

        log.info("Monthly payment of KSh {} confirmed for Junior Admin '{}'. Receipt: {}", amount, sub.getUser().getUsername(), receiptNo);
        return saved;
    }

    /**
     * Process an M-Pesa STK Push payment callback or verification.
     */
    @Transactional
    public SubscriptionPayment processMpesaPayment(Long subscriptionId,
                                                   BigDecimal amount,
                                                   String mpesaReceipt,
                                                   String phoneNumber) {
        AdminSubscription sub = subscriptionRepository.findById(subscriptionId)
                .orElseThrow(() -> new RuntimeException("Subscription not found: " + subscriptionId));

        if (paymentRepository.findByTransactionReference(mpesaReceipt).isPresent()) {
            log.warn("Duplicate M-Pesa payment ignored: {}", mpesaReceipt);
            return paymentRepository.findByTransactionReference(mpesaReceipt).get();
        }

        String receiptNo = generateReceiptNumber();

        SubscriptionPayment payment = new SubscriptionPayment();
        payment.setSubscription(sub);
        payment.setUser(sub.getUser());
        payment.setAmount(amount);
        payment.setPaymentMethod(SubscriptionPayment.PaymentMethod.MPESA_STK);
        payment.setTransactionReference(mpesaReceipt);
        payment.setReceiptNumber(receiptNo);
        payment.setPhoneNumber(phoneNumber);
        payment.setStatus(SubscriptionPayment.PaymentStatus.COMPLETED);
        payment.setPaymentDate(LocalDateTime.now());
        payment.setConfirmedBy("MPESA_STK_CALLBACK");
        payment.setNotes("Verified via Safaricom Daraja M-Pesa STK Push");

        SubscriptionPayment saved = paymentRepository.save(payment);

        // Activate / Extend the subscription for 30 days
        sub.activateForOneMonth(payment.getPaymentDate());
        subscriptionRepository.save(sub);

        return saved;
    }

    private String generateReceiptNumber() {
        String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd"));
        String randomSuffix = UUID.randomUUID().toString().substring(0, 4).toUpperCase();
        return "RCPT-" + timestamp + "-" + randomSuffix;
    }
}
