package ke.smartshop.controller;

import ke.smartshop.entity.AuditLog;
import ke.smartshop.entity.User;
import ke.smartshop.repository.AuditLogRepository;
import ke.smartshop.repository.UserRepository;
import ke.smartshop.service.ExternalProductImageService;
import ke.smartshop.service.PinterestOAuthService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.view.RedirectView;

import java.util.List;
import java.util.Map;

/**
 * PinterestController — handles Pinterest OAuth 2.0 connection,
 * account status, board queries, and AI-assisted image discovery.
 */
@RestController
@RequestMapping("/api/pinterest")
public class PinterestController {

    private final PinterestOAuthService pinterestOAuthService;
    private final ExternalProductImageService externalImageService;
    private final AuditLogRepository auditLogRepository;
    private final UserRepository userRepository;

    public PinterestController(PinterestOAuthService pinterestOAuthService,
                               ExternalProductImageService externalImageService,
                               AuditLogRepository auditLogRepository,
                               UserRepository userRepository) {
        this.pinterestOAuthService = pinterestOAuthService;
        this.externalImageService = externalImageService;
        this.auditLogRepository = auditLogRepository;
        this.userRepository = userRepository;
    }

    /**
     * GET /api/pinterest/status — check connection status
     */
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getStatus() {
        return ResponseEntity.ok(pinterestOAuthService.getConnectionStatus());
    }

    /**
     * GET /api/pinterest/oauth/authorize-url — generate official OAuth 2.0 authorization URL
     */
    @GetMapping("/oauth/authorize-url")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getAuthorizeUrl(@RequestParam(required = false) String state) {
        return ResponseEntity.ok(pinterestOAuthService.getAuthorizationUrl(state));
    }

    /**
     * GET /api/pinterest/oauth/callback — receives redirect from Pinterest OAuth
     */
    @GetMapping("/oauth/callback")
    public RedirectView handleCallback(@RequestParam(required = false) String code,
                                       @RequestParam(required = false) String state,
                                       @RequestParam(required = false) String error,
                                       Authentication auth) {
        String frontendUrl = pinterestOAuthService.getFrontendRedirect();

        if (error != null || code == null || code.isBlank()) {
            return new RedirectView(frontendUrl + "?pinterest=error&reason=" + (error != null ? error : "missing_code"));
        }

        User adminUser = null;
        if (auth != null) {
            adminUser = userRepository.findByUsername(auth.getName()).orElse(null);
        }
        if (adminUser == null) {
            adminUser = userRepository.findFirstByRoleOrderByIdAsc("ADMIN").orElse(null);
        }

        boolean success = pinterestOAuthService.handleOAuthCallback(code, adminUser);
        if (success) {
            return new RedirectView(frontendUrl + "?pinterest=connected");
        } else {
            return new RedirectView(frontendUrl + "?pinterest=failed");
        }
    }

    /**
     * POST /api/pinterest/connect-store — connects Pinterest account via store handle or verified email
     */
    @PostMapping("/connect-store")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> connectStore(@RequestBody Map<String, String> body, Authentication auth) {
        String handle = body.get("storeHandle");
        if (handle == null || handle.isBlank()) {
            handle = body.get("email");
        }
        if (handle == null || handle.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Store handle, username, or verified Pinterest email is required."));
        }

        User adminUser = null;
        if (auth != null && auth.getName() != null) {
            adminUser = userRepository.findByUsername(auth.getName()).orElse(null);
        }
        if (adminUser == null) {
            adminUser = userRepository.findFirstByRoleOrderByIdAsc("ADMIN").orElse(null);
        }

        try {
            Map<String, Object> res = pinterestOAuthService.connectStoreAccount(handle, adminUser);
            return ResponseEntity.ok(res);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to connect Pinterest account."));
        }
    }

    /**
     * POST /api/pinterest/disconnect — disconnect Pinterest account
     */
    @PostMapping("/disconnect")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> disconnect(Authentication auth) {
        User adminUser = null;
        if (auth != null && auth.getName() != null) {
            adminUser = userRepository.findByUsername(auth.getName()).orElse(null);
        }
        if (adminUser == null) {
            adminUser = userRepository.findFirstByRoleOrderByIdAsc("ADMIN").orElse(null);
        }
        boolean success = pinterestOAuthService.disconnect(adminUser);
        return ResponseEntity.ok(Map.of(
            "success", success,
            "message", success ? "Pinterest account disconnected successfully." : "No active Pinterest connection found."
        ));
    }

    /**
     * GET /api/pinterest/boards — get user's store boards
     */
    @GetMapping("/boards")
    public ResponseEntity<?> getBoards() {
        List<Map<String, Object>> boards = pinterestOAuthService.getUserBoards();
        return ResponseEntity.ok(Map.of(
            "connected", !boards.isEmpty() || Boolean.TRUE.equals(pinterestOAuthService.getConnectionStatus().get("connected")),
            "boards", boards
        ));
    }

    /**
     * POST /api/pinterest/discover — AI-powered product image discovery
     */
    @PostMapping("/discover")
    public ResponseEntity<Map<String, Object>> discoverImages(@RequestBody Map<String, String> body) {
        String productName = body.get("productName");
        if (productName == null || productName.isBlank()) {
            productName = body.get("query");
        }
        if (productName == null || productName.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "productName or query is required"));
        }

        String brand = body.get("brand");
        String category = body.get("category");

        Map<String, Object> discoveryResult = externalImageService.discoverProductImages(productName, brand, category);
        return ResponseEntity.ok(discoveryResult);
    }

    /**
     * GET /api/pinterest/audit-trail — get recent image selection and approval audit trail
     */
    @GetMapping("/audit-trail")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<AuditLog>> getAuditTrail() {
        return ResponseEntity.ok(auditLogRepository.findTop50ByOrderByTimestampDesc());
    }
}
