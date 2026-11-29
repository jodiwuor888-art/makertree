package ke.smartshop.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;

/**
 * Standard RFC 6238 Time-based One-Time Password (TOTP) Service.
 * Implements HMAC-SHA1 TOTP verification and Base32 encoding with pure Java.
 */
@Service
public class MfaService {

    private static final Logger log = LoggerFactory.getLogger(MfaService.class);
    private static final String BASE32_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    private static final int TIME_STEP_SECONDS = 30;
    private static final int DIGITS = 6;
    private static final SecureRandom secureRandom = new SecureRandom();

    /**
     * Generate a new 16-byte random secret encoded as Base32 (26-32 chars).
     */
    public String generateSecret() {
        byte[] buffer = new byte[20];
        secureRandom.nextBytes(buffer);
        return encodeBase32(buffer);
    }

    /**
     * Format standard otpauth:// URI for QR code generators / Authenticator Apps.
     */
    public String generateTotpUri(String secret, String username, String issuer) {
        String encodedIssuer = URLEncoder.encode(issuer != null ? issuer : "Mama Velma Smart Shop", StandardCharsets.UTF_8);
        String encodedUser = URLEncoder.encode(username != null ? username : "user", StandardCharsets.UTF_8);
        return String.format("otpauth://totp/%s:%s?secret=%s&issuer=%s&algorithm=SHA1&digits=%d&period=%d",
                encodedIssuer, encodedUser, secret, encodedIssuer, DIGITS, TIME_STEP_SECONDS);
    }

    /**
     * Verify a 6-digit TOTP code against the secret key.
     * Allows 1 period (30s) drift before and after for clock synchronization.
     */
    public boolean verifyTotp(String secretKey, String code) {
        if (secretKey == null || code == null || code.trim().length() != DIGITS) {
            return false;
        }

        try {
            int inputCode = Integer.parseInt(code.trim());
            byte[] keyBytes = decodeBase32(secretKey.trim());
            long currentWindow = System.currentTimeMillis() / 1000 / TIME_STEP_SECONDS;

            // Check current window, -1 window, +1 window
            for (int i = -1; i <= 1; i++) {
                int calculatedCode = generateCodeForWindow(keyBytes, currentWindow + i);
                if (calculatedCode == inputCode) {
                    return true;
                }
            }
        } catch (Exception e) {
            log.warn("TOTP verification error: {}", e.getMessage());
        }
        return false;
    }

    /**
     * Generate 8 random one-time recovery backup codes.
     */
    public List<String> generateBackupCodes() {
        List<String> codes = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            StringBuilder sb = new StringBuilder();
            for (int j = 0; j < 8; j++) {
                sb.append(secureRandom.nextInt(10));
            }
            codes.add(sb.toString());
        }
        return codes;
    }

    private int generateCodeForWindow(byte[] key, long window) throws Exception {
        byte[] data = ByteBuffer.allocate(8).putLong(window).array();
        Mac mac = Mac.getInstance("HmacSHA1");
        mac.init(new SecretKeySpec(key, "HmacSHA1"));
        byte[] hash = mac.doFinal(data);

        int offset = hash[hash.length - 1] & 0x0F;
        int binary = ((hash[offset] & 0x7F) << 24)
                | ((hash[offset + 1] & 0xFF) << 16)
                | ((hash[offset + 2] & 0xFF) << 8)
                | (hash[offset + 3] & 0xFF);

        return binary % (int) Math.pow(10, DIGITS);
    }

    private static String encodeBase32(byte[] data) {
        StringBuilder result = new StringBuilder();
        int buffer = 0;
        int bitsLeft = 0;
        for (byte b : data) {
            buffer = (buffer << 8) | (b & 0xFF);
            bitsLeft += 8;
            while (bitsLeft >= 5) {
                bitsLeft -= 5;
                result.append(BASE32_CHARS.charAt((buffer >> bitsLeft) & 0x1F));
            }
        }
        if (bitsLeft > 0) {
            buffer = buffer << (5 - bitsLeft);
            result.append(BASE32_CHARS.charAt(buffer & 0x1F));
        }
        return result.toString();
    }

    private static byte[] decodeBase32(String base32) {
        String clean = base32.toUpperCase().replaceAll("[^A-Z2-7]", "");
        List<Byte> bytes = new ArrayList<>();
        int buffer = 0;
        int bitsLeft = 0;
        for (char c : clean.toCharArray()) {
            int val = BASE32_CHARS.indexOf(c);
            if (val < 0) continue;
            buffer = (buffer << 5) | val;
            bitsLeft += 5;
            if (bitsLeft >= 8) {
                bitsLeft -= 8;
                bytes.add((byte) ((buffer >> bitsLeft) & 0xFF));
            }
        }
        byte[] res = new byte[bytes.size()];
        for (int i = 0; i < bytes.size(); i++) {
            res[i] = bytes.get(i);
        }
        return res;
    }
}
