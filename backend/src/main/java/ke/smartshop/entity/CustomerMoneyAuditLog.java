package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * CustomerMoneyAuditLog entity — immutable audit trail for all events on customer money records
 * (recording, partial collection, full collection, notes edit, cancellation).
 */
@Entity
@Table(name = "customer_money_audit_logs", indexes = {
    @Index(name = "idx_cm_audit_money", columnList = "customer_money_id"),
    @Index(name = "idx_cm_audit_performed_at", columnList = "performed_at")
})
public class CustomerMoneyAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_money_id", nullable = false)
    private CustomerMoney customerMoney;

    @NotBlank
    @Column(name = "action", nullable = false, length = 50)
    private String action; // RECORDED, COLLECTED, PARTIALLY_COLLECTED, EDITED, CANCELLED

    @NotBlank
    @Column(name = "description", nullable = false, columnDefinition = "TEXT")
    private String description;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "performed_by")
    private User performedBy;

    @NotNull
    @Column(name = "performed_at", nullable = false)
    private LocalDateTime performedAt = LocalDateTime.now();

    @Column(name = "previous_balance", precision = 15, scale = 2)
    private BigDecimal previousBalance;

    @Column(name = "new_balance", precision = 15, scale = 2)
    private BigDecimal newBalance;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @PrePersist
    public void onPrePersist() {
        if (this.performedAt == null) this.performedAt = LocalDateTime.now();
    }

    // Getters and Setters

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public CustomerMoney getCustomerMoney() { return customerMoney; }
    public void setCustomerMoney(CustomerMoney customerMoney) { this.customerMoney = customerMoney; }

    public String getAction() { return action; }
    public void setAction(String action) { this.action = action; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public User getPerformedBy() { return performedBy; }
    public void setPerformedBy(User performedBy) { this.performedBy = performedBy; }

    public LocalDateTime getPerformedAt() { return performedAt; }
    public void setPerformedAt(LocalDateTime performedAt) { this.performedAt = performedAt; }

    public BigDecimal getPreviousBalance() { return previousBalance; }
    public void setPreviousBalance(BigDecimal previousBalance) { this.previousBalance = previousBalance; }

    public BigDecimal getNewBalance() { return newBalance; }
    public void setNewBalance(BigDecimal newBalance) { this.newBalance = newBalance; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }
}
