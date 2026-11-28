package ke.smartshop.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * AuditLog entity — maintains an immutable record of product registration,
 * image selection, approvals, and OAuth connection events.
 */
@Entity
@Table(name = "audit_logs")
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 50)
    private String action; // PRODUCT_REGISTRATION, PRODUCT_APPROVAL, IMAGE_SELECTION, IMAGE_APPROVAL, IMAGE_REJECTION, PINTEREST_OAUTH

    @Column(name = "product_id")
    private Long productId;

    @Column(name = "product_name")
    private String productName;

    @Column(name = "image_source", length = 50)
    private String imageSource;

    @Column(name = "image_reference", columnDefinition = "TEXT")
    private String imageReference;

    @com.fasterxml.jackson.annotation.JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "performed_by")
    private User performedBy;

    @Column(name = "performed_by_username", length = 100)
    private String performedByUsername;

    @Column(nullable = false)
    private LocalDateTime timestamp;

    @Column(columnDefinition = "TEXT")
    private String details;

    public AuditLog() {
        this.timestamp = LocalDateTime.now();
    }

    public AuditLog(String action, Long productId, String productName, String imageSource,
                    String imageReference, User performedBy, String details) {
        this.action = action;
        this.productId = productId;
        this.productName = productName;
        this.imageSource = imageSource;
        this.imageReference = imageReference;
        this.performedBy = performedBy;
        this.performedByUsername = performedBy != null ? performedBy.getUsername() : "SYSTEM";
        this.details = details;
        this.timestamp = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getAction() { return action; }
    public void setAction(String action) { this.action = action; }

    public Long getProductId() { return productId; }
    public void setProductId(Long productId) { this.productId = productId; }

    public String getProductName() { return productName; }
    public void setProductName(String productName) { this.productName = productName; }

    public String getImageSource() { return imageSource; }
    public void setImageSource(String imageSource) { this.imageSource = imageSource; }

    public String getImageReference() { return imageReference; }
    public void setImageReference(String imageReference) { this.imageReference = imageReference; }

    public User getPerformedBy() { return performedBy; }
    public void setPerformedBy(User performedBy) { this.performedBy = performedBy; }

    public String getPerformedByUsername() { return performedByUsername; }
    public void setPerformedByUsername(String performedByUsername) { this.performedByUsername = performedByUsername; }

    public LocalDateTime getTimestamp() { return timestamp; }
    public void setTimestamp(LocalDateTime timestamp) { this.timestamp = timestamp; }

    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }
}
