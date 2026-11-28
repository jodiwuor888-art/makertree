package ke.smartshop.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

/**
 * PinterestAccount entity — stores connected Pinterest OAuth 2.0 credentials and profile.
 * Tokens are kept strictly server-side and never exposed to the frontend.
 */
@Entity
@Table(name = "pinterest_accounts")
public class PinterestAccount {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "is_connected", nullable = false)
    private Boolean isConnected = false;

    @Column(length = 100)
    private String username;

    @Column(name = "account_type", length = 50)
    private String accountType;

    @Column(name = "profile_image", columnDefinition = "TEXT")
    private String profileImage;

    @Column(name = "access_token", columnDefinition = "TEXT")
    private String accessToken;

    @Column(name = "refresh_token", columnDefinition = "TEXT")
    private String refreshToken;

    @Column(name = "scope", length = 255)
    private String scope;

    @Column(name = "token_expires_at")
    private LocalDateTime tokenExpiresAt;

    @Column(name = "connected_at")
    private LocalDateTime connectedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "connected_by")
    private User connectedBy;

    public PinterestAccount() {}

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Boolean getIsConnected() { return isConnected; }
    public void setIsConnected(Boolean connected) { isConnected = connected; }

    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }

    public String getAccountType() { return accountType; }
    public void setAccountType(String accountType) { this.accountType = accountType; }

    public String getProfileImage() { return profileImage; }
    public void setProfileImage(String profileImage) { this.profileImage = profileImage; }

    public String getAccessToken() { return accessToken; }
    public void setAccessToken(String accessToken) { this.accessToken = accessToken; }

    public String getRefreshToken() { return refreshToken; }
    public void setRefreshToken(String refreshToken) { this.refreshToken = refreshToken; }

    public String getScope() { return scope; }
    public void setScope(String scope) { this.scope = scope; }

    public LocalDateTime getTokenExpiresAt() { return tokenExpiresAt; }
    public void setTokenExpiresAt(LocalDateTime tokenExpiresAt) { this.tokenExpiresAt = tokenExpiresAt; }

    public LocalDateTime getConnectedAt() { return connectedAt; }
    public void setConnectedAt(LocalDateTime connectedAt) { this.connectedAt = connectedAt; }

    public User getConnectedBy() { return connectedBy; }
    public void setConnectedBy(User connectedBy) { this.connectedBy = connectedBy; }
}
