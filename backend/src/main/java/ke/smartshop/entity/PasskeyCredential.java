package ke.smartshop.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * PasskeyCredential — Stores WebAuthn/FIDO2 public key credential metadata on server.
 * Never stores biometric data (fingerprint or face). Devices verify biometrics locally.
 */
@Entity
@Table(name = "passkey_credentials")
public class PasskeyCredential {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "credential_id", nullable = false, unique = true, length = 512)
    private String credentialId; // Base64URL encoded credential ID

    @Column(name = "public_key", nullable = false, columnDefinition = "TEXT")
    private String publicKey; // Base64URL encoded COSE/PEM public key

    @Column(name = "device_name", length = 150)
    private String deviceName; // e.g. "Pixel 8 Pro Fingerprint", "Windows Hello Laptop", "YubiKey 5 NFC"

    @Column(name = "authenticator_type", length = 100)
    private String authenticatorType; // 'PLATFORM' (built-in sensor) | 'CROSS_PLATFORM' (USB/NFC key)

    @Column(name = "sign_count", nullable = false)
    private Long signCount = 0L; // Signature counter to prevent replay attacks

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "last_used_at")
    private LocalDateTime lastUsedAt;

    public PasskeyCredential() {}

    public PasskeyCredential(User user, String credentialId, String publicKey, String deviceName, String authenticatorType) {
        this.user = user;
        this.credentialId = credentialId;
        this.publicKey = publicKey;
        this.deviceName = deviceName;
        this.authenticatorType = authenticatorType;
        this.signCount = 0L;
    }

    @PrePersist
    protected void onCreate() {
        this.createdAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public String getCredentialId() { return credentialId; }
    public void setCredentialId(String credentialId) { this.credentialId = credentialId; }

    public String getPublicKey() { return publicKey; }
    public void setPublicKey(String publicKey) { this.publicKey = publicKey; }

    public String getDeviceName() { return deviceName; }
    public void setDeviceName(String deviceName) { this.deviceName = deviceName; }

    public String getAuthenticatorType() { return authenticatorType; }
    public void setAuthenticatorType(String authenticatorType) { this.authenticatorType = authenticatorType; }

    public Long getSignCount() { return signCount; }
    public void setSignCount(Long signCount) { this.signCount = signCount; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getLastUsedAt() { return lastUsedAt; }
    public void setLastUsedAt(LocalDateTime lastUsedAt) { this.lastUsedAt = lastUsedAt; }
}
