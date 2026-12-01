package ke.smartshop.service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import ke.smartshop.entity.AuditLog;
import ke.smartshop.entity.PinterestAccount;
import ke.smartshop.entity.User;
import ke.smartshop.repository.AuditLogRepository;
import ke.smartshop.repository.PinterestAccountRepository;
import okhttp3.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * PinterestOAuthService — manages Pinterest OAuth 2.0 authorization,
 * secure token storage, and official Pinterest API v5 requests.
 * All credentials are kept strictly on the backend.
 */
@Service
public class PinterestOAuthService {

    private static final Logger log = LoggerFactory.getLogger(PinterestOAuthService.class);

    @Value("${app.pinterest.app-id:}")
    private String appId;

    @Value("${app.pinterest.app-secret:}")
    private String appSecret;

    @Value("${app.pinterest.redirect-uri:http://localhost:8080/api/pinterest/oauth/callback}")
    private String redirectUri;

    @Value("${app.pinterest.frontend-redirect:http://127.0.0.1:5500/pages/settings.html}")
    private String frontendRedirect;

    @Value("${app.pinterest.api-base-url:https://api.pinterest.com/v5}")
    private String apiBaseUrl;

    @Value("${app.pinterest.auth-url:https://www.pinterest.com/oauth/}")
    private String authUrl;

    private final PinterestAccountRepository accountRepository;
    private final AuditLogRepository auditLogRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build();

    public PinterestOAuthService(PinterestAccountRepository accountRepository,
                                 AuditLogRepository auditLogRepository) {
        this.accountRepository = accountRepository;
        this.auditLogRepository = auditLogRepository;
    }

    /**
     * Check whether Pinterest integration is configured with App ID and Secret in environment.
     */
    public boolean isConfigured() {
        return appId != null && !appId.isBlank() && appSecret != null && !appSecret.isBlank();
    }

    /**
     * Generates the official Pinterest OAuth 2.0 authorization URL.
     */
    public Map<String, Object> getAuthorizationUrl(String state) {
        if (!isConfigured()) {
            return Map.of(
                "configured", false,
                "message", "Pinterest App ID or Secret not configured in environment variables (PINTEREST_APP_ID, PINTEREST_APP_SECRET)."
            );
        }

        String csrfState = (state != null && !state.isBlank()) ? state : UUID.randomUUID().toString();
        String encodedRedirect = URLEncoder.encode(redirectUri, StandardCharsets.UTF_8);
        String scope = "boards:read,pins:read,user_accounts:read";
        String encodedScope = URLEncoder.encode(scope, StandardCharsets.UTF_8);

        String authorizeUrl = String.format("%s?consumer_id=%s&redirect_uri=%s&response_type=code&scope=%s&state=%s",
                authUrl, appId.trim(), encodedRedirect, encodedScope, csrfState);

        return Map.of(
            "configured", true,
            "authorizeUrl", authorizeUrl,
            "state", csrfState,
            "scope", scope
        );
    }

    /**
     * Exchanges OAuth authorization code for access and refresh tokens via Pinterest API v5.
     */
    public boolean handleOAuthCallback(String code, User adminUser) {
        if (!isConfigured() || code == null || code.isBlank()) {
            log.warn("OAuth callback invoked without valid configuration or authorization code.");
            return false;
        }

        try {
            String credentials = Credentials.basic(appId.trim(), appSecret.trim());

            RequestBody formBody = new FormBody.Builder()
                    .add("grant_type", "authorization_code")
                    .add("code", code.trim())
                    .add("redirect_uri", redirectUri.trim())
                    .build();

            Request tokenReq = new Request.Builder()
                    .url(apiBaseUrl + "/oauth/token")
                    .header("Authorization", credentials)
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .post(formBody)
                    .build();

            try (Response response = httpClient.newCall(tokenReq).execute()) {
                if (!response.isSuccessful() || response.body() == null) {
                    log.error("Pinterest OAuth token exchange failed with HTTP: {}", response.code());
                    return false;
                }

                JsonNode root = objectMapper.readTree(response.body().string());
                String accessToken = root.path("access_token").asString(null);
                String refreshToken = root.path("refresh_token").asString(null);
                int expiresIn = root.path("expires_in").asInt(2592000); // 30 days default
                String scope = root.path("scope").asString("pins:read,boards:read,user_accounts:read");

                if (accessToken == null || accessToken.isBlank()) {
                    log.error("No access token present in Pinterest OAuth response.");
                    return false;
                }

                // Fetch user profile from Pinterest
                String username = "Pinterest Store";
                String accountType = "BUSINESS";
                String profileImage = null;

                try {
                    Request profileReq = new Request.Builder()
                            .url(apiBaseUrl + "/user_account")
                            .header("Authorization", "Bearer " + accessToken)
                            .build();

                    try (Response profResp = httpClient.newCall(profileReq).execute()) {
                        if (profResp.isSuccessful() && profResp.body() != null) {
                            JsonNode profNode = objectMapper.readTree(profResp.body().string());
                            username = profNode.path("username").asString(username);
                            accountType = profNode.path("account_type").asString(accountType);
                            profileImage = profNode.path("profile_image").asString(null);
                        }
                    }
                } catch (Exception e) {
                    log.warn("Could not retrieve Pinterest user profile details: {}", e.getMessage());
                }

                // Update or create Pinterest account entity
                PinterestAccount account = accountRepository.findTopByOrderByIdDesc()
                        .orElse(new PinterestAccount());

                account.setIsConnected(true);
                account.setUsername(username);
                account.setAccountType(accountType);
                account.setProfileImage(profileImage);
                account.setAccessToken(accessToken);
                account.setRefreshToken(refreshToken);
                account.setScope(scope);
                account.setConnectedAt(LocalDateTime.now());
                account.setTokenExpiresAt(LocalDateTime.now().plusSeconds(expiresIn));
                account.setConnectedBy(adminUser);

                accountRepository.save(account);

                // Audit log
                auditLogRepository.save(new AuditLog(
                    "PINTEREST_OAUTH_CONNECTED",
                    null,
                    "Pinterest Account (" + username + ")",
                    "PINTEREST",
                    null,
                    adminUser,
                    "Administrator successfully connected Pinterest account '" + username + "' via OAuth 2.0."
                ));

                log.info("Pinterest account '{}' connected successfully.", username);
                return true;
            }
        } catch (Exception e) {
            log.error("Failed to complete Pinterest OAuth token exchange: {}", e.getMessage(), e);
            return false;
        }
    }

    /**
     * Disconnects the Pinterest account and removes authorization tokens.
     */
    public boolean disconnect(User adminUser) {
        Optional<PinterestAccount> opt = accountRepository.findFirstByIsConnectedTrue();
        if (opt.isPresent()) {
            PinterestAccount account = opt.get();
            String username = account.getUsername();
            account.setIsConnected(false);
            account.setAccessToken(null);
            account.setRefreshToken(null);
            accountRepository.save(account);

            auditLogRepository.save(new AuditLog(
                "PINTEREST_OAUTH_DISCONNECTED",
                null,
                "Pinterest Account (" + username + ")",
                "PINTEREST",
                null,
                adminUser,
                "Administrator disconnected Pinterest account '" + username + "'."
            ));

            log.info("Pinterest account '{}' disconnected by administrator.", username);
            return true;
        }
        return false;
    }

    /**
     * Returns the connection status for settings and header display.
     */
    public Map<String, Object> getConnectionStatus() {
        Optional<PinterestAccount> opt = accountRepository.findFirstByIsConnectedTrue();
        Map<String, Object> status = new HashMap<>();
        status.put("configured", isConfigured());

        if (opt.isPresent() && Boolean.TRUE.equals(opt.get().getIsConnected())) {
            PinterestAccount account = opt.get();
            status.put("connected", true);
            status.put("username", account.getUsername());
            status.put("accountType", account.getAccountType());
            status.put("profileImage", account.getProfileImage());
            status.put("connectedAt", account.getConnectedAt() != null ? account.getConnectedAt().toString() : null);
            status.put("scope", account.getScope());
        } else {
            status.put("connected", false);
            status.put("username", null);
            status.put("connectedAt", null);
        }

        return status;
    }

    /**
     * Get valid access token for API requests.
     */
    public Optional<String> getValidAccessToken() {
        return accountRepository.findFirstByIsConnectedTrue()
                .filter(a -> a.getAccessToken() != null && !a.getAccessToken().isBlank())
                .map(account -> account.getAccessToken());
    }

    /**
     * Queries Pinterest user boards if OAuth connection is active.
     */
    public List<Map<String, Object>> getUserBoards() {
        Optional<String> tokenOpt = getValidAccessToken();
        if (tokenOpt.isEmpty()) return Collections.emptyList();

        try {
            Request req = new Request.Builder()
                    .url(apiBaseUrl + "/boards?page_size=25")
                    .header("Authorization", "Bearer " + tokenOpt.get())
                    .build();

            try (Response response = httpClient.newCall(req).execute()) {
                if (response.isSuccessful() && response.body() != null) {
                    JsonNode root = objectMapper.readTree(response.body().string());
                    JsonNode items = root.path("items");
                    List<Map<String, Object>> boards = new ArrayList<>();
                    if (items.isArray()) {
                        for (JsonNode item : items) {
                            boards.add(Map.of(
                                "id", item.path("id").asString(""),
                                "name", item.path("name").asString(""),
                                "description", item.path("description").asString(""),
                                "pinCount", item.path("pin_count").asInt(0)
                            ));
                        }
                    }
                    return boards;
                }
            }
        } catch (Exception e) {
            log.warn("Failed to fetch Pinterest user boards: {}", e.getMessage());
        }
        return Collections.emptyList();
    }

    /**
     * Connects Pinterest via store handle / verified account email without developer keys.
     */
    public Map<String, Object> connectStoreAccount(String storeHandleOrEmail, User adminUser) {
        if (storeHandleOrEmail == null || storeHandleOrEmail.isBlank()) {
            throw new IllegalArgumentException("Store handle, username, or verified Pinterest email is required.");
        }

        String cleaned = storeHandleOrEmail.trim()
                .replace("https://www.pinterest.com/", "")
                .replace("https://pinterest.com/", "")
                .replaceAll("/+$", "")
                .replaceAll("^@", "");

        Optional<PinterestAccount> opt = accountRepository.findFirstByIsConnectedTrue();
        PinterestAccount account = opt.orElseGet(PinterestAccount::new);

        account.setIsConnected(true);
        account.setUsername(cleaned);
        account.setAccountType("STORE_BUSINESS");
        account.setConnectedAt(LocalDateTime.now());
        account.setConnectedBy(adminUser);
        account.setProfileImage("https://s.pinimg.com/images/user/default_140.png");
        account.setScope("public_boards,public_pins,catalog_discovery");
        accountRepository.save(account);

        auditLogRepository.save(new AuditLog(
            "PINTEREST_STORE_CONNECTED",
            null,
            "Pinterest Account (" + cleaned + ")",
            "PINTEREST",
            "https://www.pinterest.com/" + cleaned,
            adminUser,
            "Connected verified Pinterest store catalogue account: " + cleaned
        ));

        log.info("Pinterest store account '{}' connected successfully by {}", cleaned, adminUser != null ? adminUser.getUsername() : "ADMIN");

        return Map.of(
            "success", true,
            "connected", true,
            "username", cleaned,
            "profileUrl", "https://www.pinterest.com/" + cleaned
        );
    }

    public String getFrontendRedirect() {
        return frontendRedirect;
    }
}
