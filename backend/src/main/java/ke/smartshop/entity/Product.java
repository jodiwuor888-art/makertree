package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Product entity — represents a stock item in the shop.
 * No default data: all records come from real user input.
 */
@Entity
@Table(name = "products")
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank(message = "Product name is required")
    @Size(max = 255, message = "Product name must not exceed 255 characters")
    @Column(nullable = false)
    private String name;

    @Size(max = 100)
    private String category;

    @Size(max = 100)
    @Column(name = "subcategory")
    private String subcategory;

    @Size(max = 100)
    @Column(name = "brand")
    private String brand;

    @Size(max = 50)
    @Column(name = "packaging_type")
    private String packagingType;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "buying_price", precision = 15, scale = 2)
    private BigDecimal buyingPrice = BigDecimal.ZERO;

    @NotNull(message = "Unit price is required")
    @DecimalMin(value = "0.01", message = "Unit price must be greater than zero")
    @Column(name = "unit_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal unitPrice;

    @Column(name = "base_unit", length = 50)
    private String baseUnit = "Piece";

    @Column(name = "selling_method", length = 30)
    private String sellingMethod = "STANDARD"; // "STANDARD" (Method A) or "MULTIPLE_OPTIONS" (Method B)

    @OneToMany(mappedBy = "product", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    private java.util.List<ProductUnit> sellingUnits = new java.util.ArrayList<>();

    @Size(max = 50)
    @Column(name = "size", length = 50)
    private String size;

    @Size(max = 50)
    @Column(name = "color", length = 50)
    private String color;

    @Size(max = 150)
    @Column(name = "supplier", length = 150)
    private String supplier;

    @Column(name = "is_fashion", nullable = false)
    private Boolean isFashion = false;

    @Column(name = "is_fashion_product", nullable = false)
    private Boolean isFashionProduct = false;

    @Min(value = 0, message = "Initial quantity must be zero or greater")
    @Column(name = "initial_quantity", nullable = false)
    private Integer initialQuantity;

    @Min(value = 0, message = "Remaining quantity cannot be negative")
    @Column(name = "remaining_quantity", nullable = false)
    private Integer remainingQuantity;

    @Min(value = 0, message = "Minimum stock threshold cannot be negative")
    @Column(name = "min_stock_threshold", nullable = false)
    private Integer minStockThreshold = 5;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;

    // ---- Image fields ----
    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    @Column(name = "image_file_path", columnDefinition = "TEXT")
    private String imageFilePath;

    @Column(name = "image_source", length = 50)
    private String imageSource;

    @Column(name = "image_source_url", columnDefinition = "TEXT")
    private String imageSourceUrl;

    @Column(name = "image_type", length = 30)
    private String imageType;

    @Column(name = "image_approved")
    private Boolean imageApproved = false;

    @Column(name = "pinterest_pin_url", columnDefinition = "TEXT")
    private String pinterestPinUrl;

    @Column(name = "creator_attribution", length = 255)
    private String creatorAttribution;

    @Column(name = "image_license", length = 255)
    private String imageLicense;

    @Column(name = "image_approval_status", length = 30)
    private String imageApprovalStatus = "PENDING"; // APPROVED, PENDING, REJECTED

    @Column(name = "product_approval_status", length = 30)
    private String productApprovalStatus = "APPROVED"; // APPROVED, PENDING, DRAFT

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "selected_by")
    private User selectedBy;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "approved_by")
    private User approvedBy;

    // ---- AI metadata fields ----
    @Column(name = "ai_suggested_category", length = 100)
    private String aiSuggestedCategory;

    @Column(name = "ai_suggested_description", columnDefinition = "TEXT")
    private String aiSuggestedDescription;

    @Column(name = "ai_analyzed")
    private Boolean aiAnalyzed = false;

    // ---- Audit fields ----
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public Product() {}

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
        if (this.remainingQuantity == null) {
            this.remainingQuantity = this.initialQuantity;
        }
        // Keep is_fashion and is_fashion_product in sync
        if (this.isFashion == null) this.isFashion = false;
        if (this.isFashionProduct == null) this.isFashionProduct = this.isFashion;
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
        // Keep is_fashion and is_fashion_product in sync
        if (this.isFashionProduct == null) this.isFashionProduct = this.isFashion != null ? this.isFashion : false;
    }

    public BigDecimal getTotalRemainingValue() {
        if (unitPrice == null || remainingQuantity == null) return BigDecimal.ZERO;
        return unitPrice.multiply(BigDecimal.valueOf(remainingQuantity));
    }

    public String getStockStatus() {
        if (remainingQuantity == null || remainingQuantity == 0) return "SOLD_OUT";
        if (remainingQuantity <= minStockThreshold) return "LOW_STOCK";
        return "IN_STOCK";
    }

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getSubcategory() { return subcategory; }
    public void setSubcategory(String subcategory) { this.subcategory = subcategory; }

    public String getBrand() { return brand; }
    public void setBrand(String brand) { this.brand = brand; }

    public String getPackagingType() { return packagingType; }
    public void setPackagingType(String packagingType) { this.packagingType = packagingType; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public BigDecimal getBuyingPrice() { return buyingPrice != null ? buyingPrice : BigDecimal.ZERO; }
    public void setBuyingPrice(BigDecimal buyingPrice) { this.buyingPrice = buyingPrice; }

    public BigDecimal getUnitPrice() { return unitPrice; }
    public void setUnitPrice(BigDecimal unitPrice) { this.unitPrice = unitPrice; }

    public String getBaseUnit() { return baseUnit != null && !baseUnit.isBlank() ? baseUnit : "Piece"; }
    public void setBaseUnit(String baseUnit) { this.baseUnit = baseUnit; }

    public String getSellingMethod() {
        if (sellingMethod != null && !sellingMethod.isBlank()) return sellingMethod;
        if (sellingUnits != null && sellingUnits.size() > 1) return "MULTIPLE_OPTIONS";
        return "STANDARD";
    }
    public void setSellingMethod(String sellingMethod) {
        this.sellingMethod = (sellingMethod != null && !sellingMethod.isBlank()) ? sellingMethod.trim().toUpperCase() : "STANDARD";
    }

    public java.util.List<ProductUnit> getSellingUnits() { return sellingUnits != null ? sellingUnits : new java.util.ArrayList<>(); }
    public void setSellingUnits(java.util.List<ProductUnit> sellingUnits) { this.sellingUnits = sellingUnits; }

    public String getSize() { return size; }
    public void setSize(String size) { this.size = size; }

    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }

    public String getSupplier() { return supplier; }
    public void setSupplier(String supplier) { this.supplier = supplier; }

    public Integer getInitialQuantity() { return initialQuantity; }
    public void setInitialQuantity(Integer initialQuantity) { this.initialQuantity = initialQuantity; }

    public Integer getRemainingQuantity() { return remainingQuantity; }
    public void setRemainingQuantity(Integer remainingQuantity) { this.remainingQuantity = remainingQuantity; }

    public Integer getMinStockThreshold() { return minStockThreshold; }
    public void setMinStockThreshold(Integer minStockThreshold) { this.minStockThreshold = minStockThreshold; }

    public LocalDate getExpiryDate() { return expiryDate; }
    public void setExpiryDate(LocalDate expiryDate) { this.expiryDate = expiryDate; }

    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }

    public String getImageFilePath() { return imageFilePath; }
    public void setImageFilePath(String imageFilePath) { this.imageFilePath = imageFilePath; }

    public String getImageSource() { return imageSource; }
    public void setImageSource(String imageSource) { this.imageSource = imageSource; }

    public String getImageSourceUrl() { return imageSourceUrl; }
    public void setImageSourceUrl(String imageSourceUrl) { this.imageSourceUrl = imageSourceUrl; }

    public String getImageType() { return imageType; }
    public void setImageType(String imageType) { this.imageType = imageType; }

    public Boolean getImageApproved() { return imageApproved; }
    public void setImageApproved(Boolean imageApproved) { this.imageApproved = imageApproved; }

    public String getPinterestPinUrl() { return pinterestPinUrl; }
    public void setPinterestPinUrl(String pinterestPinUrl) { this.pinterestPinUrl = pinterestPinUrl; }

    public String getCreatorAttribution() { return creatorAttribution; }
    public void setCreatorAttribution(String creatorAttribution) { this.creatorAttribution = creatorAttribution; }

    public String getImageLicense() { return imageLicense; }
    public void setImageLicense(String imageLicense) { this.imageLicense = imageLicense; }

    public String getImageApprovalStatus() { return imageApprovalStatus; }
    public void setImageApprovalStatus(String imageApprovalStatus) { this.imageApprovalStatus = imageApprovalStatus; }

    public String getProductApprovalStatus() { return productApprovalStatus; }
    public void setProductApprovalStatus(String productApprovalStatus) { this.productApprovalStatus = productApprovalStatus; }

    public User getSelectedBy() { return selectedBy; }
    public void setSelectedBy(User selectedBy) { this.selectedBy = selectedBy; }

    public User getApprovedBy() { return approvedBy; }
    public void setApprovedBy(User approvedBy) { this.approvedBy = approvedBy; }

    public String getAiSuggestedCategory() { return aiSuggestedCategory; }
    public void setAiSuggestedCategory(String aiSuggestedCategory) { this.aiSuggestedCategory = aiSuggestedCategory; }

    public String getAiSuggestedDescription() { return aiSuggestedDescription; }
    public void setAiSuggestedDescription(String aiSuggestedDescription) { this.aiSuggestedDescription = aiSuggestedDescription; }

    public Boolean getAiAnalyzed() { return aiAnalyzed; }
    public void setAiAnalyzed(Boolean aiAnalyzed) { this.aiAnalyzed = aiAnalyzed; }

    public User getCreatedBy() { return createdBy; }
    public void setCreatedBy(User createdBy) { this.createdBy = createdBy; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public Boolean getIsFashion() { return isFashion != null ? isFashion : false; }
    public void setIsFashion(Boolean isFashion) { this.isFashion = isFashion != null ? isFashion : false; this.isFashionProduct = this.isFashion; }

    public Boolean getIsFashionProduct() { return isFashionProduct != null ? isFashionProduct : false; }
    public void setIsFashionProduct(Boolean v) { this.isFashionProduct = v != null ? v : false; this.isFashion = this.isFashionProduct; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }
}
