package ke.smartshop.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * AuthRateLimiterService — Brute-force protection and progressive lockout.
 * Limits failed login attempts per username and IP address.
 */
@Service
public class AuthRateLimiterService {

    private static final Logger log = LoggerFactory.getLogger(AuthRateLimiterService.class);

    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final long LOCKOUT_DURATION_SECONDS = 15 * 60; // 15 minutes

    private static class AttemptCounter {
        int attempts;
        long lockedUntilEpochSec;

        AttemptCounter(int attempts) {
            this.attempts = attempts;
            this.lockedUntilEpochSec = 0;
        }
    }

    private final Map<String, AttemptCounter> cache = new ConcurrentHashMap<>();

    /**
     * Check whether identifier or IP is currently locked out.
     */
    public boolean isLocked(String identifier, String ip) {
        long now = Instant.now().getEpochSecond();
        String key = buildKey(identifier, ip);
        AttemptCounter counter = cache.get(key);
        if (counter == null) return false;

        if (counter.lockedUntilEpochSec > now) {
            return true;
        }

        // If lockout expired, reset
        if (counter.lockedUntilEpochSec > 0 && counter.lockedUntilEpochSec <= now) {
            cache.remove(key);
            return false;
        }

        return false;
    }

    /**
     * Get remaining lockout duration in seconds, or 0 if not locked.
     */
    public long getRemainingLockoutSeconds(String identifier, String ip) {
        long now = Instant.now().getEpochSecond();
        String key = buildKey(identifier, ip);
        AttemptCounter counter = cache.get(key);
        if (counter == null) return 0;
        return Math.max(0, counter.lockedUntilEpochSec - now);
    }

    /**
     * Record a failed login attempt. Returns true if this attempt triggered a lockout.
     */
    public boolean recordFailure(String identifier, String ip) {
        String key = buildKey(identifier, ip);
        long now = Instant.now().getEpochSecond();

        AttemptCounter counter = cache.compute(key, (k, existing) -> {
            if (existing == null || (existing.lockedUntilEpochSec > 0 && existing.lockedUntilEpochSec <= now)) {
                return new AttemptCounter(1);
            }
            existing.attempts++;
            return existing;
        });

        if (counter.attempts >= MAX_FAILED_ATTEMPTS) {
            counter.lockedUntilEpochSec = now + LOCKOUT_DURATION_SECONDS;
            log.warn("Security Alert: Account/IP '{}' locked out for 15 minutes after {} failed attempts.", key, counter.attempts);
            return true;
        }

        return false;
    }

    /**
     * Clear failed attempts on successful login.
     */
    public void recordSuccess(String identifier, String ip) {
        String key = buildKey(identifier, ip);
        cache.remove(key);
    }

    private String buildKey(String identifier, String ip) {
        String idClean = identifier != null ? identifier.toLowerCase().trim() : "unknown";
        String ipClean = ip != null ? ip.trim() : "unknown";
        return idClean + "@" + ipClean;
    }
}
