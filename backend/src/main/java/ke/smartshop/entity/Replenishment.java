package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "replenishments")
public class Replenishment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @Min(value = 1, message = "Quantity added must be at least 1")
    @Column(name = "quantity_added", nullable = false)
    private Integer quantityAdded;

    @Column(name = "previous_qty", nullable = false)
    private Integer previousQty;

    @Column(name = "new_qty", nullable = false)
    private Integer newQty;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "performed_by")
    private User performedBy;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public Replenishment() {}

    public static ReplenishmentBuilder builder() {
        return new ReplenishmentBuilder();
    }

    public static class ReplenishmentBuilder {
        private Product product;
        private Integer quantityAdded;
        private Integer previousQty;
        private Integer newQty;
        private User performedBy;
        private String notes;

        public ReplenishmentBuilder product(Product product) { this.product = product; return this; }
        public ReplenishmentBuilder quantityAdded(Integer quantityAdded) { this.quantityAdded = quantityAdded; return this; }
        public ReplenishmentBuilder previousQty(Integer previousQty) { this.previousQty = previousQty; return this; }
        public ReplenishmentBuilder newQty(Integer newQty) { this.newQty = newQty; return this; }
        public ReplenishmentBuilder performedBy(User performedBy) { this.performedBy = performedBy; return this; }
        public ReplenishmentBuilder notes(String notes) { this.notes = notes; return this; }

        public Replenishment build() {
            Replenishment r = new Replenishment();
            r.setProduct(this.product);
            r.setQuantityAdded(this.quantityAdded);
            r.setPreviousQty(this.previousQty);
            r.setNewQty(this.newQty);
            r.setPerformedBy(this.performedBy);
            r.setNotes(this.notes);
            return r;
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

    public Integer getQuantityAdded() { return quantityAdded; }
    public void setQuantityAdded(Integer quantityAdded) { this.quantityAdded = quantityAdded; }

    public Integer getPreviousQty() { return previousQty; }
    public void setPreviousQty(Integer previousQty) { this.previousQty = previousQty; }

    public Integer getNewQty() { return newQty; }
    public void setNewQty(Integer newQty) { this.newQty = newQty; }

    public User getPerformedBy() { return performedBy; }
    public void setPerformedBy(User performedBy) { this.performedBy = performedBy; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
