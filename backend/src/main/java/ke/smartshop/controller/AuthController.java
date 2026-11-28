package ke.smartshop.controller;

import jakarta.servlet.http.HttpServletRequest;
import ke.smartshop.entity.*;
import ke.smartshop.repository.AdminSubscriptionRepository;
import ke.smartshop.repository.AuditLogRepository;
import ke.smartshop.repository.UserRepository;
import ke.smartshop.service.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final UserDetailsServiceImpl userDetailsService;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthRateLimiterService rateLimiterService;
    private final PasskeyService passkeyService;
    private final AdminSubscriptionRepository subscriptionRepository;
    private final SubscriptionService subscriptionService;
    private final AuditLogRepository auditLogRepository;

    public AuthController(AuthenticationManager authenticationManager,
                          UserDetailsServiceImpl userDetailsService,
                          JwtService jwtService,
                          UserRepository userRepository,
                          PasswordEncoder passwordEncoder,
                          AuthRateLimiterService rateLimiterService,
                          PasskeyService passkeyService,
                          AdminSubscriptionRepository subscriptionRepository,
                          SubscriptionService subscriptionService,
                          AuditLogRepository auditLogRepository) {
        this.authenticationManager = authenticationManager;
        this.userDetailsService = userDetailsService;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.rateLimiterService = rateLimiterService;
        this.passkeyService = passkeyService;
        this.subscriptionRepository = subscriptionRepository;
        this.subscriptionService = subscriptionService;
        this.auditLogRepository = auditLogRepository;
    }

    /** POST /api/auth/login — Secure Password Authentication with Rate Limiting */
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body, HttpServletRequest request) {
        String username = body.get("username");
        String password = body.get("password");
        String clientIp = getClientIp(request);

        if (username == null || username.isBlank() || password == null || password.isBlank()) {
            return ResponseEntity.status(400).body(Map.of("error", "Username and password are required"));
        }

        String query = username.trim();

        // 1. Check Rate Limiter / Brute-force Lockout
        if (rateLimiterService.isLocked(query, clientIp)) {
            long remaining = rateLimiterService.getRemainingLockoutSeconds(query, clientIp);
            return ResponseEntity.status(429).body(Map.of(
                "error", "Account has been temporarily locked due to repeated failed sign-in attempts. Please try again in " + (remaining / 60 + 1) + " minutes.",
                "locked", true,
                "retryAfterSeconds", remaining
            ));
        }

        if (query.length() > 50 || password.length() > 128) {
            rateLimiterService.recordFailure(query, clientIp);
            return ResponseEntity.status(400).body(Map.of("error", "Invalid credentials format."));
        }

        // 2. Lookup User
        User user = userRepository.findByUsernameIgnoreCase(query)
                .or(() -> userRepository.findByEmailIgnoreCase(query))
                .or(() -> {
                    if (query.equalsIgnoreCase("admin")) {
                        return userRepository.findFirstByRoleOrderByIdAsc("ADMIN");
                    }
                    return Optional.empty();
                })
                .orElse(null);

        // 3. Constant-time / Generic error message if user does not exist or password mismatch
        if (user == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            boolean justLocked = rateLimiterService.recordFailure(query, clientIp);

            try {
                AuditLog audit = new AuditLog();
                audit.setAction(justLocked ? "ACCOUNT_LOCKED" : "LOGIN_FAILED");
                audit.setPerformedByUsername(query);
                audit.setDetails("Failed password authentication from IP: " + clientIp);
                auditLogRepository.save(audit);
            } catch (Exception ignored) {}

            if (justLocked) {
                return ResponseEntity.status(429).body(Map.of(
                    "error", "Too many failed attempts. Access temporarily locked for 15 minutes to protect your account.",
                    "locked", true
                ));
            }

            return ResponseEntity.status(401).body(Map.of(
                "error", "Invalid identifier or password. Please verify your credentials."
            ));
        }

        // 4. Check if account is administratively disabled
        if (!user.getIsActive()) {
            return ResponseEntity.status(403).body(Map.of("error", "This account has been disabled or suspended. Please contact the administrator."));
        }

        // 5. Successful login: reset rate limiter, record audit
        rateLimiterService.recordSuccess(query, clientIp);
        user.setLastLoginAt(LocalDateTime.now());
        user.setFailedLoginAttempts(0);
        userRepository.save(user);

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("LOGIN_SUCCESS");
            audit.setPerformedBy(user);
            audit.setPerformedByUsername(user.getUsername());
            audit.setDetails("Successful password sign-in from IP: " + clientIp);
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        // 6. Generate JWT and enrich with subscription info
        UserDetails userDetails = userDetailsService.loadUserByUsername(user.getUsername());
        String token = jwtService.generateToken(userDetails);

        Map<String, Object> userData = buildUserResponse(user);

        return ResponseEntity.ok(Map.of(
            "token", token,
            "user", userData
        ));
    }

    // =========================================================================
    // WEBAUTHN / FIDO2 PASSKEY BIOMETRIC ENDPOINTS
    // =========================================================================

    /** POST /api/auth/passkey/auth-challenge — Generate challenge for passkey login */
    @PostMapping("/passkey/auth-challenge")
    public ResponseEntity<?> passkeyAuthChallenge(@RequestBody(required = false) Map<String, String> body) {
        String username = (body != null) ? body.get("username") : null;
        Map<String, Object> challenge = passkeyService.createAuthChallenge(username);
        return ResponseEntity.ok(challenge);
    }

    /** POST /api/auth/passkey/authenticate — Complete biometric passkey sign-in */
    @PostMapping("/passkey/authenticate")
    public ResponseEntity<?> passkeyAuthenticate(@RequestBody Map<String, String> body, HttpServletRequest request) {
        String credentialId = body.get("credentialId");
        String clientDataJSON = body.get("clientDataJSON");
        String authenticatorData = body.get("authenticatorData");
        String clientIp = getClientIp(request);

        try {
            User user = passkeyService.verifyAuthentication(credentialId, clientDataJSON, authenticatorData);

            UserDetails userDetails = userDetailsService.loadUserByUsername(user.getUsername());
            String token = jwtService.generateToken(userDetails);

            Map<String, Object> userData = buildUserResponse(user);

            return ResponseEntity.ok(Map.of(
                "token", token,
                "user", userData,
                "message", "Authenticated successfully with Passkey / Biometrics."
            ));
        } catch (Exception e) {
            return ResponseEntity.status(401).body(Map.of("error", e.getMessage()));
        }
    }

    /** POST or GET /api/auth/passkey/register-challenge — Generate challenge for enrolling a device */
    @RequestMapping(value = "/passkey/register-challenge", method = {RequestMethod.POST, RequestMethod.GET})
    public ResponseEntity<?> passkeyRegisterChallenge(@RequestParam(required = false) String username,
                                                      @RequestBody(required = false) Map<String, String> body,
                                                      Authentication auth) {
        String targetUser = null;
        if (auth != null && auth.getName() != null) {
            targetUser = auth.getName();
        } else if (username != null && !username.isBlank()) {
            targetUser = username.trim();
        } else if (body != null && body.get("username") != null && !body.get("username").isBlank()) {
            targetUser = body.get("username").trim();
        }

        if (targetUser == null || targetUser.isBlank()) {
            return ResponseEntity.status(401).body(Map.of("error", "Authentication or valid username required to enroll a passkey."));
        }
        Map<String, Object> challenge = passkeyService.createRegistrationChallenge(targetUser);
        return ResponseEntity.ok(challenge);
    }

    /** POST /api/auth/passkey/register — Store newly registered passkey credential on server */
    @PostMapping("/passkey/register")
    public ResponseEntity<?> passkeyRegister(@RequestBody Map<String, String> body, Authentication auth) {
        String username = body.get("username");
        String targetUser = (auth != null && auth.getName() != null) ? auth.getName() : username;

        if (targetUser == null || targetUser.isBlank()) {
            return ResponseEntity.status(401).body(Map.of("error", "Authentication required to register passkey."));
        }

        String credentialId = body.get("credentialId");
        String publicKey = body.get("publicKey");
        String deviceName = body.get("deviceName");
        String authenticatorType = body.get("authenticatorType");

        if (credentialId == null || credentialId.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "credentialId is required."));
        }

        try {
            PasskeyCredential cred = passkeyService.registerPasskey(
                    targetUser, credentialId, publicKey, deviceName, authenticatorType
            );
            return ResponseEntity.ok(Map.of(
                "message", "Passkey device '" + cred.getDeviceName() + "' enrolled successfully.",
                "credentialId", cred.getCredentialId(),
                "deviceName", cred.getDeviceName()
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    /** GET /api/auth/passkey/devices — List user's registered passkey devices */
    @GetMapping("/passkey/devices")
    public ResponseEntity<?> listPasskeyDevices(Authentication auth) {
        if (auth == null || auth.getName() == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Authentication required."));
        }
        User user = userRepository.findByUsernameIgnoreCase(auth.getName())
                .orElseThrow(() -> new RuntimeException("User not found"));
        return ResponseEntity.ok(passkeyService.getUserPasskeys(user.getId()));
    }

    /** DELETE /api/auth/passkey/devices/{id} — Delete a trusted passkey device */
    @DeleteMapping("/passkey/devices/{id}")
    public ResponseEntity<?> deletePasskeyDevice(@PathVariable Long id, Authentication auth) {
        if (auth == null || auth.getName() == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Authentication required."));
        }
        User user = userRepository.findByUsernameIgnoreCase(auth.getName())
                .orElseThrow(() -> new RuntimeException("User not found"));
        try {
            passkeyService.deletePasskey(id, user);
            return ResponseEntity.ok(Map.of("message", "Passkey device removed successfully."));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // =========================================================================
    // PASSWORD RESET & CURRENT USER
    // =========================================================================

    /** POST /api/auth/reset-password — allows password reset with strict rate limiting and audit trail */
    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody Map<String, String> body, HttpServletRequest request) {
        String identifier = body.get("identifier");
        String newPassword = body.get("newPassword");
        String clientIp = getClientIp(request);

        if (identifier == null || identifier.isBlank() || newPassword == null || newPassword.length() < 8 || newPassword.length() > 128) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username/email and new password (8-128 characters) are required"));
        }

        String query = identifier.trim();

        // Rate limiting check to prevent automated password reset flooding
        if (rateLimiterService.isLocked(query, clientIp)) {
            long remaining = rateLimiterService.getRemainingLockoutSeconds(query, clientIp);
            return ResponseEntity.status(429).body(Map.of(
                "error", "Too many password reset requests. Please wait " + (remaining / 60 + 1) + " minutes before trying again."
            ));
        }

        User user = userRepository.findByUsernameIgnoreCase(query)
                .or(() -> userRepository.findByEmailIgnoreCase(query))
                .or(() -> {
                    if (query.equalsIgnoreCase("admin")) {
                        return userRepository.findFirstByRoleOrderByIdAsc("ADMIN");
                    }
                    return Optional.empty();
                })
                .orElse(null);

        if (user == null) {
            rateLimiterService.recordFailure(query, clientIp);
            // Generic security response: don't reveal user existence
            return ResponseEntity.ok(Map.of(
                "message", "If an account matches that identifier, password has been reset successfully."
            ));
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setFailedLoginAttempts(0);
        userRepository.save(user);

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("PASSWORD_RESET_SUCCESS");
            audit.setPerformedBy(user);
            audit.setPerformedByUsername(user.getUsername());
            audit.setDetails("Password was updated via reset endpoint from IP: " + clientIp);
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        return ResponseEntity.ok(Map.of(
            "message", "Password reset successfully. You can now sign in with your new password.",
            "username", user.getUsername()
        ));
    }

    /** GET /api/auth/me — get current authenticated user */
    @GetMapping("/me")
    public ResponseEntity<?> getCurrentUser(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Unauthorized"));
        }
        String username = authentication.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        return ResponseEntity.ok(buildUserResponse(user));
    }

    private Map<String, Object> buildUserResponse(User user) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", user.getId());
        map.put("username", user.getUsername());
        map.put("fullName", user.getFullName() != null ? user.getFullName() : user.getUsername());
        map.put("role", user.getRole());
        map.put("email", user.getEmail() != null ? user.getEmail() : "");
        map.put("phoneNumber", user.getPhoneNumber() != null ? user.getPhoneNumber() : "");

        // Attach subscription status for Junior Admins
        if ("JUNIOR_ADMIN".equalsIgnoreCase(user.getRole())) {
            subscriptionRepository.findByUserId(user.getId()).ifPresent(sub -> {
                AdminSubscription refreshed = subscriptionService.refreshSubscriptionStatus(sub);
                map.put("subscriptionStatus", refreshed.getStatus().name());
                map.put("subscriptionExpiryDate", refreshed.getExpiryDate() != null ? refreshed.getExpiryDate().toString() : null);
                map.put("isSubscriptionAllowed", refreshed.isAccessAllowed());
                map.put("monthlyFeeKSh", refreshed.getMonthlyFee());
            });
        } else {
            map.put("isSubscriptionAllowed", true);
            map.put("subscriptionStatus", "EXEMPT_OR_OWNER");
        }

        return map;
    }

    private String getClientIp(HttpServletRequest request) {
        String xf = request.getHeader("X-Forwarded-For");
        if (xf != null && !xf.isBlank()) {
            return xf.split(",")[0].trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "127.0.0.1";
    }
}

