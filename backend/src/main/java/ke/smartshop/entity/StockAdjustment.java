package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "stock_adjustments")
public class StockAdjustment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @NotBlank
    @Column(name = "adjustment_type", nullable = false, length = 20)
    private String adjustmentType;

    @Min(value = 1)
    @Column(name = "quantity_adjusted", nullable = false)
    private Integer quantityAdjusted;

    @Column(name = "previous_qty", nullable = false)
    private Integer previousQty;

    @Column(name = "new_qty", nullable = false)
    private Integer newQty;

    @NotBlank
    @Column(name = "reason", nullable = false, columnDefinition = "TEXT")
    private String reason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "approved_by")
    private User approvedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public StockAdjustment() {}

    public static StockAdjustmentBuilder builder() {
        return new StockAdjustmentBuilder();
    }

    public static class StockAdjustmentBuilder {
        private Product product;
        private String adjustmentType;
        private Integer quantityAdjusted;
        private Integer previousQty;
        private Integer newQty;
        private String reason;
        private User approvedBy;

        public StockAdjustmentBuilder product(Product product) { this.product = product; return this; }
        public StockAdjustmentBuilder adjustmentType(String adjustmentType) { this.adjustmentType = adjustmentType; return this; }
        public StockAdjustmentBuilder quantityAdjusted(Integer quantityAdjusted) { this.quantityAdjusted = quantityAdjusted; return this; }
        public StockAdjustmentBuilder previousQty(Integer previousQty) { this.previousQty = previousQty; return this; }
        public StockAdjustmentBuilder newQty(Integer newQty) { this.newQty = newQty; return this; }
        public StockAdjustmentBuilder reason(String reason) { this.reason = reason; return this; }
        public StockAdjustmentBuilder approvedBy(User approvedBy) { this.approvedBy = approvedBy; return this; }

        public StockAdjustment build() {
            StockAdjustment sa = new StockAdjustment();
            sa.setProduct(this.product);
            sa.setAdjustmentType(this.adjustmentType);
            sa.setQuantityAdjusted(this.quantityAdjusted);
            sa.setPreviousQty(this.previousQty);
            sa.setNewQty(this.newQty);
            sa.setReason(this.reason);
            sa.setApprovedBy(this.approvedBy);
            return sa;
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

    public String getAdjustmentType() { return adjustmentType; }
    public void setAdjustmentType(String adjustmentType) { this.adjustmentType = adjustmentType; }

    public Integer getQuantityAdjusted() { return quantityAdjusted; }
    public void setQuantityAdjusted(Integer quantityAdjusted) { this.quantityAdjusted = quantityAdjusted; }

    public Integer getPreviousQty() { return previousQty; }
    public void setPreviousQty(Integer previousQty) { this.previousQty = previousQty; }

    public Integer getNewQty() { return newQty; }
    public void setNewQty(Integer newQty) { this.newQty = newQty; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public User getApprovedBy() { return approvedBy; }
    public void setApprovedBy(User approvedBy) { this.approvedBy = approvedBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
