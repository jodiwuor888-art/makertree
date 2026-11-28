package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Debt entity — tracks money owed to the business/system owner.
 * Formula: remainingBalance = originalAmount - amountPaid
 */
@Entity
@Table(name = "debts")
public class Debt {

    public enum DebtType {
        MONEY_LENT,
        PRODUCT_CREDIT,
        SERVICE_DEBT,
        BUSINESS_DEBT,
        OTHER
    }

    public enum DebtStatus {
        UNPAID,
        PARTIALLY_PAID,
        PAID,
        OVERDUE
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Column(name = "debt_reference", nullable = false, unique = true, length = 50)
    private String debtReference;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "debtor_id", nullable = false)
    private Debtor debtor;

    @NotNull
    @Column(name = "debt_type", nullable = false, length = 50)
    private String debtType;

    @NotBlank
    @Column(name = "reason", nullable = false, columnDefinition = "TEXT")
    private String reason;

    @NotNull
    @DecimalMin("0.01")
    @Column(name = "original_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal originalAmount;

    @NotNull
    @Column(name = "amount_paid", nullable = false, precision = 15, scale = 2)
    private BigDecimal amountPaid = BigDecimal.ZERO;

    @NotNull
    @Column(name = "remaining_balance", nullable = false, precision = 15, scale = 2)
    private BigDecimal remainingBalance;

    @NotNull
    @Column(name = "status", nullable = false, length = 30)
    private String status = DebtStatus.UNPAID.name();

    @NotNull
    @Column(name = "debt_date", nullable = false)
    private LocalDate debtDate;

    @Column(name = "due_date")
    private LocalDate dueDate;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id")
    private Product product;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public Debt() {}

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
        if (this.debtDate == null) this.debtDate = LocalDate.now();
        if (this.amountPaid == null) this.amountPaid = BigDecimal.ZERO;
        recalculateStatus();
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
        recalculateStatus();
    }

    public void recalculateStatus() {
        if (this.originalAmount == null) return;
        if (this.amountPaid == null) this.amountPaid = BigDecimal.ZERO;

        this.remainingBalance = this.originalAmount.subtract(this.amountPaid);
        if (this.remainingBalance.compareTo(BigDecimal.ZERO) <= 0) {
            this.remainingBalance = BigDecimal.ZERO;
            this.status = DebtStatus.PAID.name();
        } else {
            boolean isPastDue = this.dueDate != null && this.dueDate.isBefore(LocalDate.now());
            if (isPastDue) {
                this.status = DebtStatus.OVERDUE.name();
            } else if (this.amountPaid.compareTo(BigDecimal.ZERO) > 0) {
                this.status = DebtStatus.PARTIALLY_PAID.name();
            } else {
                this.status = DebtStatus.UNPAID.name();
            }
        }
    }

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getDebtReference() { return debtReference; }
    public void setDebtReference(String debtReference) { this.debtReference = debtReference; }

    public Debtor getDebtor() { return debtor; }
    public void setDebtor(Debtor debtor) { this.debtor = debtor; }

    public String getDebtType() { return debtType; }
    public void setDebtType(String debtType) { this.debtType = debtType; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public BigDecimal getOriginalAmount() { return originalAmount; }
    public void setOriginalAmount(BigDecimal originalAmount) { this.originalAmount = originalAmount; }

    public BigDecimal getAmountPaid() { return amountPaid; }
    public void setAmountPaid(BigDecimal amountPaid) { this.amountPaid = amountPaid; }

    public BigDecimal getRemainingBalance() { return remainingBalance; }
    public void setRemainingBalance(BigDecimal remainingBalance) { this.remainingBalance = remainingBalance; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public LocalDate getDebtDate() { return debtDate; }
    public void setDebtDate(LocalDate debtDate) { this.debtDate = debtDate; }

    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate dueDate) { this.dueDate = dueDate; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public Product getProduct() { return product; }
    public void setProduct(Product product) { this.product = product; }

    public User getCreatedBy() { return createdBy; }
    public void setCreatedBy(User createdBy) { this.createdBy = createdBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
