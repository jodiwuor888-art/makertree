package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

/**
 * Tenant entity — represents an independent registered Shop / Store in the multi-tenant SaaS.
 * All products, sales, debts, expenses, and staff belong to a specific Tenant.
 */
@Entity
@Table(name = "tenants", indexes = {
    @Index(name = "idx_tenant_code", columnList = "tenant_code", unique = true),
    @Index(name = "idx_tenant_status", columnList = "status")
})
public class Tenant {

    public enum Status {
        PENDING_APPROVAL,
        ACTIVE,
        SUSPENDED,
        CANCELLED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Size(max = 50)
    @Column(name = "tenant_code", nullable = false, unique = true, length = 50)
    private String tenantCode; // e.g. SHP-7A2B9F or MAMA-VELMA-01

    @NotBlank
    @Size(max = 150)
    @Column(name = "name", nullable = false, length = 150)
    private String name; // e.g. "Mama Velma Smart Shop"

    @Size(max = 150)
    @Column(name = "owner_name", length = 150)
    private String ownerName;

    @Size(max = 150)
    @Column(name = "owner_email", length = 150)
    private String ownerEmail;

    @Size(max = 50)
    @Column(name = "owner_phone", length = 50)
    private String ownerPhone;

    @Size(max = 100)
    @Column(name = "business_type", length = 100)
    private String businessType = "Retail Store"; // Retail, Wholesale, Boutique, Supermarket, etc.

    @Column(columnDefinition = "TEXT")
    private String address;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Status status = Status.ACTIVE;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public Tenant() {}

    public Tenant(String tenantCode, String name, String ownerName, String ownerEmail, String ownerPhone, String businessType) {
        this.tenantCode = tenantCode;
        this.name = name;
        this.ownerName = ownerName;
        this.ownerEmail = ownerEmail;
        this.ownerPhone = ownerPhone;
        this.businessType = businessType != null ? businessType : "Retail Store";
        this.status = Status.ACTIVE;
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

    public String getTenantCode() { return tenantCode; }
    public void setTenantCode(String tenantCode) { this.tenantCode = tenantCode; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getOwnerName() { return ownerName; }
    public void setOwnerName(String ownerName) { this.ownerName = ownerName; }

    public String getOwnerEmail() { return ownerEmail; }
    public void setOwnerEmail(String ownerEmail) { this.ownerEmail = ownerEmail; }

    public String getOwnerPhone() { return ownerPhone; }
    public void setOwnerPhone(String ownerPhone) { this.ownerPhone = ownerPhone; }

    public String getBusinessType() { return businessType; }
    public void setBusinessType(String businessType) { this.businessType = businessType; }

    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }

    public Status getStatus() { return status; }
    public void setStatus(Status status) { this.status = status; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
