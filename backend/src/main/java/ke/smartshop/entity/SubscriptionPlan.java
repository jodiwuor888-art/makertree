package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * SubscriptionPlan — Pre-configured monthly subscription tiers created by Super Admin.
 */
@Entity
@Table(name = "subscription_plans")
public class SubscriptionPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank(message = "Plan name is required")
    @Column(nullable = false, unique = true, length = 100)
    private String name;

    @NotNull(message = "Monthly fee is required")
    @DecimalMin(value = "0.0", message = "Fee cannot be negative")
    @Column(name = "monthly_fee", nullable = false, precision = 12, scale = 2)
    private BigDecimal monthlyFee;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "max_products")
    private Integer maxProducts; // null = unlimited

    @Column(name = "max_cashiers")
    private Integer maxCashiers; // null = unlimited

    @Column(name = "max_admin_seats", nullable = false)
    private Integer maxAdminSeats = 2;

    @Column(name = "extra_seat_price_kes", nullable = false, precision = 12, scale = 2)
    private BigDecimal extraSeatPriceKes = BigDecimal.valueOf(100.00);

    @Column(name = "has_analytics", nullable = false)
    private Boolean hasAnalytics = true;

    @Column(name = "has_custom_receipts", nullable = false)
    private Boolean hasCustomReceipts = true;

    @Column(name = "is_active", nullable = false)
    private Boolean isActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public SubscriptionPlan() {}

    public SubscriptionPlan(String name, BigDecimal monthlyFee, String description, Integer maxProducts, Integer maxCashiers) {
        this.name = name;
        this.monthlyFee = monthlyFee;
        this.description = description;
        this.maxProducts = maxProducts;
        this.maxCashiers = maxCashiers;
        this.isActive = true;
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public BigDecimal getMonthlyFee() { return monthlyFee; }
    public void setMonthlyFee(BigDecimal monthlyFee) { this.monthlyFee = monthlyFee; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public Integer getMaxProducts() { return maxProducts; }
    public void setMaxProducts(Integer maxProducts) { this.maxProducts = maxProducts; }

    public Integer getMaxCashiers() { return maxCashiers; }
    public void setMaxCashiers(Integer maxCashiers) { this.maxCashiers = maxCashiers; }

    public Integer getMaxAdminSeats() { return maxAdminSeats != null ? maxAdminSeats : 2; }
    public void setMaxAdminSeats(Integer maxAdminSeats) { this.maxAdminSeats = maxAdminSeats; }

    public BigDecimal getExtraSeatPriceKes() { return extraSeatPriceKes != null ? extraSeatPriceKes : BigDecimal.valueOf(100.00); }
    public void setExtraSeatPriceKes(BigDecimal extraSeatPriceKes) { this.extraSeatPriceKes = extraSeatPriceKes; }

    public Boolean getHasAnalytics() { return hasAnalytics != null ? hasAnalytics : true; }
    public void setHasAnalytics(Boolean hasAnalytics) { this.hasAnalytics = hasAnalytics; }

    public Boolean getHasCustomReceipts() { return hasCustomReceipts != null ? hasCustomReceipts : true; }
    public void setHasCustomReceipts(Boolean hasCustomReceipts) { this.hasCustomReceipts = hasCustomReceipts; }

    public Boolean getIsActive() { return isActive; }
    public void setIsActive(Boolean isActive) { this.isActive = isActive; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
