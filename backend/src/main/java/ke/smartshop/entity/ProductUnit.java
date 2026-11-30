package ke.smartshop.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * ProductUnit entity â€” represents a packaging or selling option for a product.
 * Examples:
 * - Single Piece (conversion: 1, e.g. KSh 50)
 * - Half Dozen (conversion: 6, e.g. KSh 280)
 * - Full Dozen (conversion: 12, e.g. KSh 540)
 * - Carton / Bale (conversion: 24, e.g. KSh 1,000)
 * - 500g Packet (conversion: 0.5, e.g. KSh 85 when base is kg)
 */
@Entity
@Table(name = "product_units")
public class ProductUnit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @NotBlank(message = "Unit name is required")
    @Column(name = "unit_name", nullable = false, length = 50)
    private String unitName;

    @NotNull(message = "Conversion factor is required")
    @DecimalMin(value = "0.0001", message = "Conversion factor must be greater than zero")
    @Column(name = "conversion_factor", nullable = false)
    private Double conversionFactor = 1.0;

    @NotNull(message = "Selling price is required")
    @DecimalMin(value = "0.01", message = "Selling price must be greater than zero")
    @Column(name = "selling_price", nullable = false, precision = 15, scale = 2)
    private BigDecimal sellingPrice;

    @Column(name = "barcode", length = 100)
    private String barcode;

    @Column(name = "is_base_unit", nullable = false)
    private Boolean isBaseUnit = false;

    @Column(name = "is_active", nullable = false)
    private Boolean isActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public ProductUnit() {
        this.createdAt = LocalDateTime.now();
    }

    public ProductUnit(Product product, String unitName, Double conversionFactor, BigDecimal sellingPrice, Boolean isBaseUnit) {
        this.product = product;
        this.unitName = unitName;
        this.conversionFactor = conversionFactor != null ? conversionFactor : 1.0;
        this.sellingPrice = sellingPrice;
        this.isBaseUnit = isBaseUnit != null ? isBaseUnit : false;
        this.createdAt = LocalDateTime.now();
    }

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Product getProduct() { return product; }
    public void setProduct(Product product) { this.product = product; }

    public String getUnitName() { return unitName; }
    public void setUnitName(String unitName) { this.unitName = unitName; }

    public Double getConversionFactor() { return conversionFactor != null ? conversionFactor : 1.0; }
    public void setConversionFactor(Double conversionFactor) { this.conversionFactor = conversionFactor; }

    public BigDecimal getSellingPrice() { return sellingPrice; }
    public void setSellingPrice(BigDecimal sellingPrice) { this.sellingPrice = sellingPrice; }

    public String getBarcode() { return barcode; }
    public void setBarcode(String barcode) { this.barcode = barcode; }

    public Boolean getIsBaseUnit() { return isBaseUnit != null && isBaseUnit; }
    public void setIsBaseUnit(Boolean isBaseUnit) { this.isBaseUnit = isBaseUnit; }

    public Boolean getIsActive() { return isActive != null ? isActive : true; }
    public void setIsActive(Boolean isActive) { this.isActive = isActive != null ? isActive : true; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
