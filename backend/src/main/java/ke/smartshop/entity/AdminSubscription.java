package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * AdminSubscription — Tracks monthly paid access for Junior Admin accounts.
 */
@Entity
@Table(name = "admin_subscriptions")
public class AdminSubscription {

    public enum Status {
        PENDING_PAYMENT,
        ACTIVE,
        GRACE_PERIOD,
        EXPIRED,
        SUSPENDED,
        CANCELLED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "plan_id")
    private SubscriptionPlan plan;

    @NotNull(message = "Monthly fee is required")
    @DecimalMin(value = "0.0", message = "Fee cannot be negative")
    @Column(name = "monthly_fee", nullable = false, precision = 12, scale = 2)
    private BigDecimal monthlyFee;

    @Column(name = "extra_admin_seats", nullable = false)
    private Integer extraAdminSeats = 0;

    @Column(name = "seat_price_kes", nullable = false, precision = 12, scale = 2)
    private BigDecimal seatPriceKes = BigDecimal.valueOf(100.00);

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Status status = Status.PENDING_PAYMENT;

    @Column(name = "start_date")
    private LocalDate startDate;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;

    @Column(name = "next_billing_date")
    private LocalDate nextBillingDate;

    @Column(name = "grace_period_days", nullable = false)
    private Integer gracePeriodDays = 3;

    @Column(name = "auto_renew", nullable = false)
    private Boolean autoRenew = true;

    @Column(name = "last_payment_date")
    private LocalDateTime lastPaymentDate;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public AdminSubscription() {}

    public AdminSubscription(User user, SubscriptionPlan plan, BigDecimal monthlyFee) {
        this.user = user;
        this.plan = plan;
        this.monthlyFee = monthlyFee;
        this.status = Status.PENDING_PAYMENT;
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

    /**
     * Check whether subscription currently permits system access.
     */
    public boolean isAccessAllowed() {
        if (status == Status.ACTIVE) return true;
        if (status == Status.GRACE_PERIOD) {
            if (expiryDate != null) {
                LocalDate graceEnd = expiryDate.plusDays(gracePeriodDays != null ? gracePeriodDays : 3);
                return !LocalDate.now().isAfter(graceEnd);
            }
            return true;
        }
        return false;
    }

    /**
     * Activate subscription for 30 days upon confirmed payment.
     */
    public void activateForOneMonth(LocalDateTime paymentTime) {
        LocalDate today = LocalDate.now();
        this.lastPaymentDate = paymentTime != null ? paymentTime : LocalDateTime.now();

        // If currently active and extending, add from current expiry date
        if (this.expiryDate != null && this.expiryDate.isAfter(today)) {
            this.expiryDate = this.expiryDate.plusDays(30);
        } else {
            this.startDate = today;
            this.expiryDate = today.plusDays(30);
        }

        this.nextBillingDate = this.expiryDate;
        this.status = Status.ACTIVE;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }

    public SubscriptionPlan getPlan() { return plan; }
    public void setPlan(SubscriptionPlan plan) { this.plan = plan; }

    public BigDecimal getMonthlyFee() { return monthlyFee; }
    public void setMonthlyFee(BigDecimal monthlyFee) { this.monthlyFee = monthlyFee; }

    public Integer getExtraAdminSeats() { return extraAdminSeats != null ? extraAdminSeats : 0; }
    public void setExtraAdminSeats(Integer extraAdminSeats) { this.extraAdminSeats = extraAdminSeats; }

    public BigDecimal getSeatPriceKes() { return seatPriceKes != null ? seatPriceKes : BigDecimal.valueOf(100.00); }
    public void setSeatPriceKes(BigDecimal seatPriceKes) { this.seatPriceKes = seatPriceKes; }

    public BigDecimal getTotalCalculatedMonthlyFee() {
        BigDecimal base = monthlyFee != null ? monthlyFee : BigDecimal.ZERO;
        int seats = getExtraAdminSeats();
        BigDecimal seatTotal = getSeatPriceKes().multiply(BigDecimal.valueOf(seats));
        return base.add(seatTotal);
    }

    public int getMaxAllowedAdminSeats() {
        int baseSeats = (plan != null && plan.getMaxAdminSeats() != null) ? plan.getMaxAdminSeats() : 2;
        return baseSeats + getExtraAdminSeats();
    }

    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }

    public LocalDate getStartDate() { return startDate; }
    public void setStartDate(LocalDate startDate) { this.startDate = startDate; }

    public LocalDate getExpiryDate() { return expiryDate; }
    public void setExpiryDate(LocalDate expiryDate) { this.expiryDate = expiryDate; }

    public LocalDate getNextBillingDate() { return nextBillingDate; }
    public void setNextBillingDate(LocalDate nextBillingDate) { this.nextBillingDate = nextBillingDate; }

    public Integer getGracePeriodDays() { return gracePeriodDays; }
    public void setGracePeriodDays(Integer gracePeriodDays) { this.gracePeriodDays = gracePeriodDays; }

    public Boolean getAutoRenew() { return autoRenew; }
    public void setAutoRenew(Boolean autoRenew) { this.autoRenew = autoRenew; }

    public LocalDateTime getLastPaymentDate() { return lastPaymentDate; }
    public void setLastPaymentDate(LocalDateTime lastPaymentDate) { this.lastPaymentDate = lastPaymentDate; }

    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
