package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * FashionExchange entity — tracks customer returns and exchanges
 * (e.g. returning size 40 shoes for size 42 shoes, different colours, or size adjustments).
 * Restores returned variant stock, reduces replacement variant stock,
 * and accounts for any price differences.
 */
@Entity
@Table(name = "fashion_exchanges")
public class FashionExchange {

    public enum ExchangeType {
        EXCHANGE_DIFFERENT_SIZE,
        EXCHANGE_DIFFERENT_COLOUR,
        EXCHANGE_DIFFERENT_PRODUCT,
        RETURN_REFUND
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Column(name = "exchange_number", nullable = false, unique = true, length = 50)
    private String exchangeNumber;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "original_sale_id")
    private Sale originalSale;

    @Column(name = "receipt_no", length = 50)
    private String receiptNo;

    @Enumerated(EnumType.STRING)
    @Column(name = "exchange_type", nullable = false, length = 40)
    private ExchangeType exchangeType;

    // Returned item
    @NotNull
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "returned_variant_id", nullable = false)
    private FashionVariant returnedVariant;

    @NotNull
    @Column(name = "returned_quantity", nullable = false)
    private Integer returnedQuantity;

    // Replacement item (can be null if pure return/refund)
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "replacement_variant_id")
    private FashionVariant replacementVariant;

    @Column(name = "replacement_quantity")
    private Integer replacementQuantity;

    // Financial difference: positive means customer paid extra; negative means customer was refunded
    @NotNull
    @Column(name = "price_difference", nullable = false, precision = 15, scale = 2)
    private BigDecimal priceDifference = BigDecimal.ZERO;

    @Column(name = "payment_method", length = 30)
    private String paymentMethod; // CASH, MPESA, NONE

    @Column(name = "reason", columnDefinition = "TEXT")
    private String reason;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "authorized_by")
    private User authorizedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public FashionExchange() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getExchangeNumber() { return exchangeNumber; }
    public void setExchangeNumber(String exchangeNumber) { this.exchangeNumber = exchangeNumber; }

    public Sale getOriginalSale() { return originalSale; }
    public void setOriginalSale(Sale originalSale) { this.originalSale = originalSale; }

    public String getReceiptNo() { return receiptNo; }
    public void setReceiptNo(String receiptNo) { this.receiptNo = receiptNo; }

    public ExchangeType getExchangeType() { return exchangeType; }
    public void setExchangeType(ExchangeType exchangeType) { this.exchangeType = exchangeType; }

    public FashionVariant getReturnedVariant() { return returnedVariant; }
    public void setReturnedVariant(FashionVariant returnedVariant) { this.returnedVariant = returnedVariant; }

    public Integer getReturnedQuantity() { return returnedQuantity; }
    public void setReturnedQuantity(Integer returnedQuantity) { this.returnedQuantity = returnedQuantity; }

    public FashionVariant getReplacementVariant() { return replacementVariant; }
    public void setReplacementVariant(FashionVariant replacementVariant) { this.replacementVariant = replacementVariant; }

    public Integer getReplacementQuantity() { return replacementQuantity; }
    public void setReplacementQuantity(Integer replacementQuantity) { this.replacementQuantity = replacementQuantity; }

    public BigDecimal getPriceDifference() { return priceDifference; }
    public void setPriceDifference(BigDecimal priceDifference) { this.priceDifference = priceDifference; }

    public String getPaymentMethod() { return paymentMethod; }
    public void setPaymentMethod(String paymentMethod) { this.paymentMethod = paymentMethod; }

    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }

    public User getAuthorizedBy() { return authorizedBy; }
    public void setAuthorizedBy(User authorizedBy) { this.authorizedBy = authorizedBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
