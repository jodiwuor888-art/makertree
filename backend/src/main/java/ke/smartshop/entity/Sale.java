package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * Sale entity — a single product sale transaction.
 * Includes receipt tracking, reversal support, and cashier audit.
 */
@Entity
@Table(name = "sales")
public class Sale {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Column(name = "receipt_no", nullable = false, unique = true, length = 30)
    private String receiptNo;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @Min(value = 1, message = "Quantity sold must be at least 1")
    @Column(name = "quantity_sold", nullable = false)
    private Integer quantitySold;

    @NotNull
    @DecimalMin("0.01")
    @Column(name = "unit_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal unitPrice;

    @NotNull
    @Column(name = "total_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal totalAmount;

    @Column(name = "unit_name", length = 50)
    private String unitName;

    @Column(name = "conversion_factor", precision = 10, scale = 4)
    private Double conversionFactor = 1.0;

    @Column(name = "base_units_deducted")
    private Integer baseUnitsDeducted;

    @Column(name = "payment_method", length = 30)
    private String paymentMethod = "CASH";

    @Column(name = "cost_price", precision = 15, scale = 2)
    private BigDecimal costPrice;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cashier_id")
    private User cashier;

    @Column(name = "is_reversed", nullable = false)
    private Boolean isReversed = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reversed_by")
    private User reversedBy;

    @Column(name = "reversal_reason", columnDefinition = "TEXT")
    private String reversalReason;

    @Column(name = "reversed_at")
    private LocalDateTime reversedAt;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public Sale() {}

    public static SaleBuilder builder() {
        return new SaleBuilder();
    }

    public static class SaleBuilder {
        private String receiptNo;
        private Product product;
        private Integer quantitySold;
        private BigDecimal unitPrice;
        private BigDecimal totalAmount;
        private String unitName;
        private Double conversionFactor = 1.0;
        private Integer baseUnitsDeducted;
        private String paymentMethod = "CASH";
        private User cashier;
        private Boolean isReversed = false;
        private User reversedBy;
        private String reversalReason;
        private LocalDateTime reversedAt;
        private String notes;

        public SaleBuilder receiptNo(String receiptNo) { this.receiptNo = receiptNo; return this; }
        public SaleBuilder product(Product product) { this.product = product; return this; }
        public SaleBuilder quantitySold(Integer quantitySold) { this.quantitySold = quantitySold; return this; }
        public SaleBuilder unitPrice(BigDecimal unitPrice) { this.unitPrice = unitPrice; return this; }
        public SaleBuilder totalAmount(BigDecimal totalAmount) { this.totalAmount = totalAmount; return this; }
        public SaleBuilder unitName(String unitName) { this.unitName = unitName; return this; }
        public SaleBuilder conversionFactor(Double conversionFactor) { this.conversionFactor = conversionFactor; return this; }
        public SaleBuilder baseUnitsDeducted(Integer baseUnitsDeducted) { this.baseUnitsDeducted = baseUnitsDeducted; return this; }
        public SaleBuilder paymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; return this; }
        public SaleBuilder cashier(User cashier) { this.cashier = cashier; return this; }
        public SaleBuilder isReversed(Boolean isReversed) { this.isReversed = isReversed; return this; }
        public SaleBuilder reversedBy(User reversedBy) { this.reversedBy = reversedBy; return this; }
        public SaleBuilder reversalReason(String reversalReason) { this.reversalReason = reversalReason; return this; }
        public SaleBuilder reversedAt(LocalDateTime reversedAt) { this.reversedAt = reversedAt; return this; }
        public SaleBuilder notes(String notes) { this.notes = notes; return this; }

        public Sale build() {
            Sale s = new Sale();
            s.setReceiptNo(this.receiptNo);
            s.setProduct(this.product);
            s.setQuantitySold(this.quantitySold);
            s.setUnitPrice(this.unitPrice);
            s.setTotalAmount(this.totalAmount);
            s.setUnitName(this.unitName);
            s.setConversionFactor(this.conversionFactor != null ? this.conversionFactor : 1.0);
            s.setBaseUnitsDeducted(this.baseUnitsDeducted);
            s.setPaymentMethod(this.paymentMethod);
            s.setCashier(this.cashier);
            s.setIsReversed(this.isReversed != null ? this.isReversed : false);
            s.setReversedBy(this.reversedBy);
            s.setReversalReason(this.reversalReason);
            s.setReversedAt(this.reversedAt);
            s.setNotes(this.notes);
            return s;
        }
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        if (this.unitPrice != null && this.quantitySold != null) {
            this.totalAmount = this.unitPrice.multiply(BigDecimal.valueOf(this.quantitySold));
        }
    }

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getReceiptNo() { return receiptNo; }
    public void setReceiptNo(String receiptNo) { this.receiptNo = receiptNo; }

    public Product getProduct() { return product; }
    public void setProduct(Product product) { this.product = product; }

    public Integer getQuantitySold() { return quantitySold; }
    public void setQuantitySold(Integer quantitySold) { this.quantitySold = quantitySold; }

    public BigDecimal getUnitPrice() { return unitPrice; }
    public void setUnitPrice(BigDecimal unitPrice) { this.unitPrice = unitPrice; }

    public BigDecimal getTotalAmount() { return totalAmount; }
    public void setTotalAmount(BigDecimal totalAmount) { this.totalAmount = totalAmount; }

    public String getUnitName() { return unitName != null ? unitName : "Piece"; }
    public void setUnitName(String unitName) { this.unitName = unitName; }

    public Double getConversionFactor() { return conversionFactor != null ? conversionFactor : 1.0; }
    public void setConversionFactor(Double conversionFactor) { this.conversionFactor = conversionFactor; }

    public Integer getBaseUnitsDeducted() {
        if (baseUnitsDeducted != null) return baseUnitsDeducted;
        if (quantitySold != null) {
            double factor = getConversionFactor();
            return (int) Math.round(quantitySold * factor);
        }
        return 0;
    }
    public void setBaseUnitsDeducted(Integer baseUnitsDeducted) { this.baseUnitsDeducted = baseUnitsDeducted; }

    public String getPaymentMethod() { return paymentMethod; }
    public void setPaymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; }

    public BigDecimal getCostPrice() { return costPrice; }
    public void setCostPrice(BigDecimal costPrice) { this.costPrice = costPrice; }

    public User getCashier() { return cashier; }
    public void setCashier(User cashier) { this.cashier = cashier; }

    public Boolean getIsReversed() { return isReversed; }
    public void setIsReversed(Boolean isReversed) { this.isReversed = isReversed; }

    public User getReversedBy() { return reversedBy; }
    public void setReversedBy(User reversedBy) { this.reversedBy = reversedBy; }

    public String getReversalReason() { return reversalReason; }
    public void setReversalReason(String reversalReason) { this.reversalReason = reversalReason; }

    public LocalDateTime getReversedAt() { return reversedAt; }
    public void setReversedAt(LocalDateTime reversedAt) { this.reversedAt = reversedAt; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }
}
