package ke.smartshop.service;

import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * In-memory Token Blacklist Service for JWT session revocation and logout.
 * Cleans up expired token entries automatically.
 */
@Service
public class TokenBlacklistService {

    // Map of jti / token -> expiry timestamp in milliseconds
    private final Map<String, Long> blacklist = new ConcurrentHashMap<>();

    public void revokeToken(String jti, long expiryMillis) {
        if (jti != null && !jti.isBlank()) {
            blacklist.put(jti, expiryMillis);
        }
    }

    public boolean isRevoked(String jti) {
        if (jti == null || jti.isBlank()) {
            return false;
        }
        Long expiry = blacklist.get(jti);
        if (expiry == null) {
            return false;
        }
        if (System.currentTimeMillis() > expiry) {
            blacklist.remove(jti);
            return false;
        }
        return true;
    }

    public void cleanup() {
        long now = System.currentTimeMillis();
        blacklist.entrySet().removeIf(entry -> now > entry.getValue());
    }
}
