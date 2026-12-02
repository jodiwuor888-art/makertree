package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * DebtSettlementReceipt entity — master customer payment receipt that can settle
 * multiple debts oldest-first and automatically transfer any overpayment into CustomerMoney.
 */
@Entity
@Table(name = "debt_settlement_receipts", indexes = {
    @Index(name = "idx_dsr_debtor", columnList = "debtor_id"),
    @Index(name = "idx_dsr_date", columnList = "payment_date"),
    @Index(name = "idx_dsr_tenant", columnList = "tenant_id")
})
public class DebtSettlementReceipt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Column(name = "payment_reference", nullable = false, unique = true, length = 50)
    private String paymentReference;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "debtor_id", nullable = false)
    private Debtor debtor;

    @NotNull
    @DecimalMin("0.01")
    @Column(name = "total_payment_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal totalPaymentAmount;

    @NotNull
    @Column(name = "amount_applied_to_debt", nullable = false, precision = 15, scale = 2)
    private BigDecimal amountAppliedToDebt = BigDecimal.ZERO;

    @NotNull
    @Column(name = "overpayment_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal overpaymentAmount = BigDecimal.ZERO;

    @NotNull
    @Column(name = "remaining_total_debt", nullable = false, precision = 15, scale = 2)
    private BigDecimal remainingTotalDebt = BigDecimal.ZERO;

    @NotNull
    @Column(name = "payment_method", nullable = false, length = 50)
    private String paymentMethod = "CASH";

    @Column(name = "external_reference", length = 100)
    private String externalReference;

    @NotNull
    @Column(name = "payment_date", nullable = false)
    private LocalDate paymentDate;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_money_id")
    private CustomerMoney customerMoney;

    @Column(name = "customer_money_reference", length = 50)
    private String customerMoneyReference;

    @Column(name = "idempotency_key", unique = true, length = 100)
    private String idempotencyKey;

    @Column(name = "is_reversed", nullable = false)
    private Boolean isReversed = false;

    @Column(name = "reversal_reason", columnDefinition = "TEXT")
    private String reversalReason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reversed_by")
    private User reversedBy;

    @Column(name = "reversed_at")
    private LocalDateTime reversedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "received_by")
    private User receivedBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public DebtSettlementReceipt() {}

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) this.createdAt = LocalDateTime.now();
        if (this.paymentDate == null) this.paymentDate = LocalDate.now();
        if (this.isReversed == null) this.isReversed = false;
        if (this.amountAppliedToDebt == null) this.amountAppliedToDebt = BigDecimal.ZERO;
        if (this.overpaymentAmount == null) this.overpaymentAmount = BigDecimal.ZERO;
        if (this.remainingTotalDebt == null) this.remainingTotalDebt = BigDecimal.ZERO;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getPaymentReference() { return paymentReference; }
    public void setPaymentReference(String paymentReference) { this.paymentReference = paymentReference; }

    public Debtor getDebtor() { return debtor; }
    public void setDebtor(Debtor debtor) { this.debtor = debtor; }

    public BigDecimal getTotalPaymentAmount() { return totalPaymentAmount; }
    public void setTotalPaymentAmount(BigDecimal totalPaymentAmount) { this.totalPaymentAmount = totalPaymentAmount; }

    public BigDecimal getAmountAppliedToDebt() { return amountAppliedToDebt; }
    public void setAmountAppliedToDebt(BigDecimal amountAppliedToDebt) { this.amountAppliedToDebt = amountAppliedToDebt; }

    public BigDecimal getOverpaymentAmount() { return overpaymentAmount; }
    public void setOverpaymentAmount(BigDecimal overpaymentAmount) { this.overpaymentAmount = overpaymentAmount; }

    public BigDecimal getRemainingTotalDebt() { return remainingTotalDebt; }
    public void setRemainingTotalDebt(BigDecimal remainingTotalDebt) { this.remainingTotalDebt = remainingTotalDebt; }

    public String getPaymentMethod() { return paymentMethod; }
    public void setPaymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; }

    public String getExternalReference() { return externalReference; }
    public void setExternalReference(String externalReference) { this.externalReference = externalReference; }

    public LocalDate getPaymentDate() { return paymentDate; }
    public void setPaymentDate(LocalDate paymentDate) { this.paymentDate = paymentDate; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public CustomerMoney getCustomerMoney() { return customerMoney; }
    public void setCustomerMoney(CustomerMoney customerMoney) { this.customerMoney = customerMoney; }

    public String getCustomerMoneyReference() { return customerMoneyReference; }
    public void setCustomerMoneyReference(String customerMoneyReference) { this.customerMoneyReference = customerMoneyReference; }

    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }

    public Boolean getIsReversed() { return isReversed; }
    public void setIsReversed(Boolean isReversed) { this.isReversed = isReversed; }

    public String getReversalReason() { return reversalReason; }
    public void setReversalReason(String reversalReason) { this.reversalReason = reversalReason; }

    public User getReversedBy() { return reversedBy; }
    public void setReversedBy(User reversedBy) { this.reversedBy = reversedBy; }

    public LocalDateTime getReversedAt() { return reversedAt; }
    public void setReversedAt(LocalDateTime reversedAt) { this.reversedAt = reversedAt; }

    public User getReceivedBy() { return receivedBy; }
    public void setReceivedBy(User receivedBy) { this.receivedBy = receivedBy; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
