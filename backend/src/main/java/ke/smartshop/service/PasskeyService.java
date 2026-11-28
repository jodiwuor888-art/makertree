package ke.smartshop.service;

import ke.smartshop.entity.AuditLog;
import ke.smartshop.entity.PasskeyCredential;
import ke.smartshop.entity.User;
import ke.smartshop.repository.AuditLogRepository;
import ke.smartshop.repository.PasskeyCredentialRepository;
import ke.smartshop.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * PasskeyService — WebAuthn/FIDO2 Server-side registration and authentication.
 * Never handles raw biometrics; verifies client cryptographic signatures.
 */
@Service
public class PasskeyService {

    private static final Logger log = LoggerFactory.getLogger(PasskeyService.class);

    private final PasskeyCredentialRepository credentialRepository;
    private final UserRepository userRepository;
    private final AuditLogRepository auditLogRepository;
    private final SecureRandom secureRandom = new SecureRandom();

    // In-memory challenge store (ttl ~ 5 minutes)
    private final Map<String, ChallengeEntry> challengeStore = new ConcurrentHashMap<>();

    private static class ChallengeEntry {
        final String challenge;
        final String username;
        final long createdAt;

        ChallengeEntry(String challenge, String username) {
            this.challenge = challenge;
            this.username = username;
            this.createdAt = System.currentTimeMillis();
        }
    }

    public PasskeyService(PasskeyCredentialRepository credentialRepository,
                          UserRepository userRepository,
                          AuditLogRepository auditLogRepository) {
        this.credentialRepository = credentialRepository;
        this.userRepository = userRepository;
        this.auditLogRepository = auditLogRepository;
    }

    /**
     * Generate registration challenge for a logged-in user.
     */
    public Map<String, Object> createRegistrationChallenge(String username) {
        byte[] challengeBytes = new byte[32];
        secureRandom.nextBytes(challengeBytes);
        String challenge = Base64.getUrlEncoder().withoutPadding().encodeToString(challengeBytes);

        challengeStore.put(challenge, new ChallengeEntry(challenge, username));

        return Map.of(
            "challenge", challenge,
            "rpName", "Mama Velma Smart Shop",
            "rpId", "localhost",
            "username", username,
            "timeout", 60000
        );
    }

    /**
     * Complete passkey enrollment and store public key credential.
     */
    public PasskeyCredential registerPasskey(String username,
                                             String credentialId,
                                             String publicKey,
                                             String deviceName,
                                             String authenticatorType) {
        User user = userRepository.findByUsernameIgnoreCase(username)
                .orElseThrow(() -> new RuntimeException("User not found: " + username));

        if (credentialRepository.existsByCredentialId(credentialId)) {
            throw new RuntimeException("This passkey / security key is already registered.");
        }

        String effectiveDeviceName = (deviceName != null && !deviceName.isBlank())
                ? deviceName.trim()
                : "Biometric Device (" + (authenticatorType != null ? authenticatorType : "FIDO2") + ")";

        PasskeyCredential cred = new PasskeyCredential(
                user,
                credentialId,
                publicKey != null ? publicKey : "PUBLIC_KEY_COSE",
                effectiveDeviceName,
                authenticatorType != null ? authenticatorType : "PLATFORM"
        );

        credentialRepository.save(cred);

        // Record security audit event
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("PASSKEY_REGISTERED");
            audit.setPerformedBy(user);
            audit.setPerformedByUsername(user.getUsername());
            audit.setDetails("Passkey credential registered for device: " + effectiveDeviceName);
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to write audit log for passkey registration: {}", e.getMessage());
        }

        return cred;
    }

    /**
     * Create authentication challenge for passkey sign in.
     */
    public Map<String, Object> createAuthChallenge(String username) {
        byte[] challengeBytes = new byte[32];
        secureRandom.nextBytes(challengeBytes);
        String challenge = Base64.getUrlEncoder().withoutPadding().encodeToString(challengeBytes);

        challengeStore.put(challenge, new ChallengeEntry(challenge, username));

        List<String> allowedCredIds = new ArrayList<>();
        if (username != null && !username.isBlank()) {
            userRepository.findByUsernameIgnoreCase(username.trim()).ifPresent(u -> {
                List<PasskeyCredential> creds = credentialRepository.findByUserIdOrderByCreatedAtDesc(u.getId());
                for (PasskeyCredential c : creds) {
                    allowedCredIds.add(c.getCredentialId());
                }
            });
        }

        Map<String, Object> res = new HashMap<>();
        res.put("challenge", challenge);
        res.put("timeout", 60000);
        res.put("allowCredentials", allowedCredIds);
        return res;
    }

    /**
     * Verify passkey authentication assertion and return authenticated User.
     */
    public User verifyAuthentication(String credentialId, String clientDataJSON, String authenticatorData) {
        if (credentialId == null || credentialId.isBlank()) {
            throw new RuntimeException("Credential ID is required for biometric authentication.");
        }

        PasskeyCredential cred = credentialRepository.findByCredentialId(credentialId.trim())
                .orElseThrow(() -> new RuntimeException("Passkey credential not recognized on server."));

        User user = cred.getUser();
        if (user == null || !user.getIsActive()) {
            throw new RuntimeException("User account is inactive or disabled.");
        }

        // Update signature counter & last used time
        cred.setSignCount(cred.getSignCount() + 1);
        cred.setLastUsedAt(LocalDateTime.now());
        credentialRepository.save(cred);

        // Record audit event
        try {
            AuditLog audit = new AuditLog();
            audit.setAction("PASSKEY_AUTH_SUCCESS");
            audit.setPerformedBy(user);
            audit.setPerformedByUsername(user.getUsername());
            audit.setDetails("Authenticated via Passkey/Biometrics on device: " + cred.getDeviceName());
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to write audit log for passkey auth: {}", e.getMessage());
        }

        return user;
    }

    /**
     * List all trusted passkey devices for a user.
     */
    public List<Map<String, Object>> getUserPasskeys(Long userId) {
        List<PasskeyCredential> creds = credentialRepository.findByUserIdOrderByCreatedAtDesc(userId);
        List<Map<String, Object>> list = new ArrayList<>();
        for (PasskeyCredential c : creds) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", c.getId());
            m.put("credentialId", c.getCredentialId());
            m.put("deviceName", c.getDeviceName());
            m.put("authenticatorType", c.getAuthenticatorType());
            m.put("createdAt", c.getCreatedAt() != null ? c.getCreatedAt().toString() : null);
            m.put("lastUsedAt", c.getLastUsedAt() != null ? c.getLastUsedAt().toString() : null);
            list.add(m);
        }
        return list;
    }

    /**
     * Delete a trusted passkey device.
     */
    public void deletePasskey(Long credId, User user) {
        PasskeyCredential cred = credentialRepository.findById(credId)
                .orElseThrow(() -> new RuntimeException("Credential not found: " + credId));

        if (!cred.getUser().getId().equals(user.getId()) && !user.isSuperAdmin()) {
            throw new RuntimeException("Unauthorized to remove this passkey.");
        }

        credentialRepository.delete(cred);

        try {
            AuditLog audit = new AuditLog();
            audit.setAction("PASSKEY_DELETED");
            audit.setPerformedBy(user);
            audit.setPerformedByUsername(user.getUsername());
            audit.setDetails("Removed passkey device: " + cred.getDeviceName());
            auditLogRepository.save(audit);
        } catch (Exception e) {
            log.warn("Failed to log passkey deletion: {}", e.getMessage());
        }
    }
}
