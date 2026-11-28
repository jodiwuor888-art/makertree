package ke.smartshop.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;

/**
 * User entity — shop staff with role-based access.
 * No default admin user is seeded — first admin is created via secure setup endpoint.
 */
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank(message = "Username is required")
    @Size(min = 3, max = 100)
    @Column(nullable = false, unique = true, length = 100)
    private String username;

    @Email(message = "Must be a valid email address")
    @Column(unique = true, length = 255)
    private String email;

    @NotBlank(message = "Password is required")
    @Column(name = "password_hash", nullable = false, length = 255)
    private String passwordHash;

    @Column(name = "full_name", length = 255)
    private String fullName;

    @NotNull
    @Column(nullable = false, length = 30)
    private String role = "CASHIER";  // 'SUPER_ADMIN' | 'ADMIN' | 'JUNIOR_ADMIN' | 'CASHIER'

    @Column(name = "phone_number", length = 30)
    private String phoneNumber;

    @Column(name = "failed_login_attempts", nullable = false)
    private Integer failedLoginAttempts = 0;

    @Column(name = "lockout_until")
    private LocalDateTime lockoutUntil;

    @Column(name = "last_login_at")
    private LocalDateTime lastLoginAt;

    @Column(name = "invited_by", length = 100)
    private String invitedBy;

    @Column(name = "invitation_token", length = 128)
    private String invitationToken;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "tenant_id")
    private Tenant tenant;

    @Column(name = "permissions", columnDefinition = "TEXT")
    private String permissions; // Comma-separated or JSON string of assigned permissions

    @Column(name = "is_suspended", nullable = false)
    private Boolean isSuspended = false;

    @Column(name = "is_active", nullable = false)
    private Boolean isActive = true;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    public User() {}

    public User(Long id, String username, String email, String passwordHash, String fullName, String role, Boolean isActive, LocalDateTime createdAt, LocalDateTime updatedAt) {
        this.id = id;
        this.username = username;
        this.email = email;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.role = role != null ? role : "CASHIER";
        this.isActive = isActive != null ? isActive : true;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    public static UserBuilder builder() {
        return new UserBuilder();
    }

    public static class UserBuilder {
        private Long id;
        private String username;
        private String email;
        private String passwordHash;
        private String fullName;
        private String role = "CASHIER";
        private Boolean isActive = true;
        private Tenant tenant;
        private String permissions;
        private Boolean isSuspended = false;

        public UserBuilder id(Long id) { this.id = id; return this; }
        public UserBuilder username(String username) { this.username = username; return this; }
        public UserBuilder email(String email) { this.email = email; return this; }
        public UserBuilder passwordHash(String passwordHash) { this.passwordHash = passwordHash; return this; }
        public UserBuilder fullName(String fullName) { this.fullName = fullName; return this; }
        public UserBuilder role(String role) { this.role = role; return this; }
        public UserBuilder isActive(Boolean isActive) { this.isActive = isActive; return this; }
        public UserBuilder tenant(Tenant tenant) { this.tenant = tenant; return this; }
        public UserBuilder permissions(String permissions) { this.permissions = permissions; return this; }
        public UserBuilder isSuspended(Boolean isSuspended) { this.isSuspended = isSuspended; return this; }

        public User build() {
            User u = new User();
            u.setId(this.id);
            u.setUsername(this.username);
            u.setEmail(this.email);
            u.setPasswordHash(this.passwordHash);
            u.setFullName(this.fullName);
            u.setRole(this.role);
            u.setIsActive(this.isActive);
            u.setTenant(this.tenant);
            u.setPermissions(this.permissions);
            u.setIsSuspended(this.isSuspended != null ? this.isSuspended : false);
            return u;
        }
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

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }

    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }

    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }

    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }

    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }

    public Boolean getIsActive() { return isActive; }
    public void setIsActive(Boolean isActive) { this.isActive = isActive; }

    public Tenant getTenant() { return tenant; }
    public void setTenant(Tenant tenant) { this.tenant = tenant; }

    public String getPermissions() { return permissions; }
    public void setPermissions(String permissions) { this.permissions = permissions; }

    public Boolean getIsSuspended() { return isSuspended != null ? isSuspended : false; }
    public void setIsSuspended(Boolean isSuspended) { this.isSuspended = isSuspended; }

    public boolean hasPermission(String requiredPermission) {
        if ("SUPER_ADMIN".equalsIgnoreCase(role) || "ADMIN".equalsIgnoreCase(role)) {
            return true;
        }
        if (permissions == null || permissions.isBlank()) {
            return false;
        }
        if (permissions.contains("ALL") || permissions.contains("*")) {
            return true;
        }
        for (String p : permissions.split(",")) {
            if (p.trim().equalsIgnoreCase(requiredPermission.trim())) {
                return true;
            }
        }
        return false;
    }

    public boolean isSuperAdmin() {
        return "SUPER_ADMIN".equalsIgnoreCase(role) || "ADMIN".equalsIgnoreCase(role);
    }

    public boolean isJuniorAdmin() {
        return "JUNIOR_ADMIN".equalsIgnoreCase(role);
    }

    public boolean isAccountNonLocked() {
        if (lockoutUntil == null) return true;
        return LocalDateTime.now().isAfter(lockoutUntil);
    }

    public Integer getFailedLoginAttempts() { return failedLoginAttempts != null ? failedLoginAttempts : 0; }
    public void setFailedLoginAttempts(Integer failedLoginAttempts) { this.failedLoginAttempts = failedLoginAttempts; }

    public LocalDateTime getLockoutUntil() { return lockoutUntil; }
    public void setLockoutUntil(LocalDateTime lockoutUntil) { this.lockoutUntil = lockoutUntil; }

    public LocalDateTime getLastLoginAt() { return lastLoginAt; }
    public void setLastLoginAt(LocalDateTime lastLoginAt) { this.lastLoginAt = lastLoginAt; }

    public String getPhoneNumber() { return phoneNumber; }
    public void setPhoneNumber(String phoneNumber) { this.phoneNumber = phoneNumber; }

    public String getInvitedBy() { return invitedBy; }
    public void setInvitedBy(String invitedBy) { this.invitedBy = invitedBy; }

    public String getInvitationToken() { return invitationToken; }
    public void setInvitationToken(String invitationToken) { this.invitationToken = invitationToken; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
