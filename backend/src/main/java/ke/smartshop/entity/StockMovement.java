package ke.smartshop.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * StockMovement — full audit ledger of every stock change.
 * Every CRUD operation on stock must create an entry here.
 */
@Entity
@Table(name = "stock_movements")
public class StockMovement {

    public enum MovementType {
        INITIAL_REGISTRATION,
        REPLENISHMENT,
        SALE,
        SALE_REVERSAL,
        ADJUSTMENT,
        CUSTOMER_RETURN,
        DAMAGED,
        EXPIRED,
        CONDITION_REMOVAL,
        FASHION_PURCHASE_RECEIPT,
        FASHION_EXCHANGE_IN,
        FASHION_EXCHANGE_OUT
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "variant_id")
    private FashionVariant variant;

    @Column(name = "variant_size", length = 50)
    private String variantSize;

    @Column(name = "variant_colour", length = 50)
    private String variantColour;

    @Enumerated(EnumType.STRING)
    @Column(name = "movement_type", nullable = false, length = 30)
    private MovementType movementType;

    @Column(name = "quantity_change", nullable = false)
    private Integer quantityChange;

    @Column(name = "previous_qty", nullable = false)
    private Integer previousQty;

    @Column(name = "new_qty", nullable = false)
    private Integer newQty;

    @Column(name = "reference_id")
    private Long referenceId;

    @Column(name = "reason", columnDefinition = "TEXT")
    private String reason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "performed_by")
    private User performedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public StockMovement() {}

    public static StockMovementBuilder builder() {
        return new StockMovementBuilder();
    }

    public static class StockMovementBuilder {
        private Product product;
        private MovementType movementType;
        private Integer quantityChange;
        private Integer previousQty;
        private Integer newQty;
        private Long referenceId;
        private String reason;
        private User performedBy;

        public StockMovementBuilder product(Product product) { this.product = product; return this; }
        public StockMovementBuilder movementType(MovementType movementType) { this.movementType = movementType; return this; }
        public StockMovementBuilder quantityChange(Integer quantityChange) { this.quantityChange = quantityChange; return this; }
        public StockMovementBuilder previousQty(Integer previousQty) { this.previousQty = previousQty; return this; }
        public StockMovementBuilder newQty(Integer newQty) { this.newQty = newQty; return this; }
        public StockMovementBuilder referenceId(Long referenceId) { this.referenceId = referenceId; return this; }
        public StockMovementBuilder reason(String reason) { this.reason = reason; return this; }
        public StockMovementBuilder performedBy(User performedBy) { this.performedBy = performedBy; return this; }

        public StockMovement build() {
            StockMovement sm = new StockMovement();
            sm.setProduct(this.product);
            sm.setMovementType(this.movementType);
            sm.setQuantityChange(this.quantityChange);
            sm.setPreviousQty(this.previousQty);
            sm.setNewQty(this.newQty);
            sm.setReferenceId(this.referenceId);
            sm.setReason(this.reason);
            sm.setPerformedBy(this.performedBy);
            return sm;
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

    public MovementType getMovementType() { return movementType; }
    public void setMovementType(MovementType movementType) { this.movementType = movementType; }

    public Integer getQuantityChange() { return quantityChange; }
    public void setQuantityChange(Integer quantityChange) { this.quantityChange = quantityChange; }

    public Integer getPreviousQty() { return previousQty; }
    public void setPreviousQty(Integer previousQty) { this.previousQty = previousQty; }

    public Integer getNewQty() { return newQty; }
    public void setNewQty(Integer newQty) { this.newQty = newQty; }

    public Long getReferenceId() { return referenceId; }
    public void setReferenceId(Long referenceId) { this.referenceId = referenceId; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public User getPerformedBy() { return performedBy; }
    public void setPerformedBy(User performedBy) { this.performedBy = performedBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public FashionVariant getVariant() { return variant; }
    public void setVariant(FashionVariant variant) { this.variant = variant; }

    public String getVariantSize() { return variantSize; }
    public void setVariantSize(String variantSize) { this.variantSize = variantSize; }

    public String getVariantColour() { return variantColour; }
    public void setVariantColour(String variantColour) { this.variantColour = variantColour; }
}
