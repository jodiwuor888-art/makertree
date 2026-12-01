package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "condition_logs")
public class ConditionLog {

    public enum ConditionType { DAMAGED, EXPIRED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @Enumerated(EnumType.STRING)
    @Column(name = "condition_type", nullable = false, length = 20)
    private ConditionType conditionType;

    @Min(value = 1)
    @Column(name = "quantity", nullable = false)
    private Integer quantity;

    @Column(name = "previous_qty", nullable = false)
    private Integer previousQty;

    @Column(name = "new_qty", nullable = false)
    private Integer newQty;

    @Column(name = "reason", columnDefinition = "TEXT")
    private String reason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "performed_by")
    private User performedBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public ConditionLog() {}

    public static ConditionLogBuilder builder() {
        return new ConditionLogBuilder();
    }

    public static class ConditionLogBuilder {
        private Product product;
        private ConditionType conditionType;
        private Integer quantity;
        private Integer previousQty;
        private Integer newQty;
        private String reason;
        private User performedBy;
        private Tenant tenant;

        public ConditionLogBuilder product(Product product) { this.product = product; return this; }
        public ConditionLogBuilder conditionType(ConditionType conditionType) { this.conditionType = conditionType; return this; }
        public ConditionLogBuilder quantity(Integer quantity) { this.quantity = quantity; return this; }
        public ConditionLogBuilder previousQty(Integer previousQty) { this.previousQty = previousQty; return this; }
        public ConditionLogBuilder newQty(Integer newQty) { this.newQty = newQty; return this; }
        public ConditionLogBuilder reason(String reason) { this.reason = reason; return this; }
        public ConditionLogBuilder performedBy(User performedBy) { this.performedBy = performedBy; return this; }
        public ConditionLogBuilder tenant(Tenant tenant) { this.tenant = tenant; return this; }

        public ConditionLog build() {
            ConditionLog cl = new ConditionLog();
            cl.setProduct(this.product);
            cl.setConditionType(this.conditionType);
            cl.setQuantity(this.quantity);
            cl.setPreviousQty(this.previousQty);
            cl.setNewQty(this.newQty);
            cl.setReason(this.reason);
            cl.setPerformedBy(this.performedBy);
            cl.setTenant(this.tenant);
            return cl;
        }
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
    }

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Product getProduct() { return product; }
    public void setProduct(Product product) { this.product = product; }

    public ConditionType getConditionType() { return conditionType; }
    public void setConditionType(ConditionType conditionType) { this.conditionType = conditionType; }

    public Integer getQuantity() { return quantity; }
    public void setQuantity(Integer quantity) { this.quantity = quantity; }

    public Integer getPreviousQty() { return previousQty; }
    public void setPreviousQty(Integer previousQty) { this.previousQty = previousQty; }

    public Integer getNewQty() { return newQty; }
    public void setNewQty(Integer newQty) { this.newQty = newQty; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public User getPerformedBy() { return performedBy; }
    public void setPerformedBy(User performedBy) { this.performedBy = performedBy; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
