package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import java.time.LocalDateTime;

/**
 * FashionCategory entity — supports clothing, footwear, and accessory categorisation.
 * e.g. Men's clothing, Women's clothing, Shoes & sneakers, Sandals & slippers, etc.
 */
@Entity
@Table(name = "fashion_categories")
public class FashionCategory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Column(nullable = false, unique = true, length = 100)
    private String name;

    @Column(length = 100)
    private String genderTarget; // MEN, WOMEN, KIDS, UNISEX

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "icon_class", length = 50)
    private String iconClass = "bi-tag";

    @Column(name = "is_active", nullable = false)
    private Boolean isActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    public FashionCategory() {}

    public FashionCategory(String name, String genderTarget, String description, String iconClass) {
        this.name = name;
        this.genderTarget = genderTarget;
        this.description = description;
        this.iconClass = iconClass != null ? iconClass : "bi-tag";
        this.isActive = true;
        this.createdAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getGenderTarget() { return genderTarget; }
    public void setGenderTarget(String genderTarget) { this.genderTarget = genderTarget; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getIconClass() { return iconClass; }
    public void setIconClass(String iconClass) { this.iconClass = iconClass; }

    public Boolean getIsActive() { return isActive; }
    public void setIsActive(Boolean active) { isActive = active; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
