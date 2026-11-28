package ke.smartshop.controller;

import ke.smartshop.entity.User;
import ke.smartshop.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/setup")
public class SetupController {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public SetupController(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    /** POST /api/setup/create-admin — only works when zero admins exist */
    @PostMapping("/create-admin")
    public ResponseEntity<?> createFirstAdmin(@RequestBody Map<String, String> body) {
        // Guard: permanently lock registration if any admin already exists
        long adminCount = userRepository.countByRole("ADMIN");
        if (adminCount > 0) {
            return ResponseEntity.status(403).body(Map.of(
                "error", "System registration is permanently locked. An administrator account already controls this system. Contact your administrator to add a staff account.",
                "setupRequired", false,
                "locked", true
            ));
        }

        String username = body.get("username");
        String password = body.get("password");
        String fullName = body.get("fullName");
        String email = body.get("email");

        if (username == null || username.isBlank() || password == null || password.length() < 8 || password.length() > 128 || username.length() > 50) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "username (max 50 chars) and password (8-128 chars) are required"
            ));
        }

        if (userRepository.existsByUsername(username.trim())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username already taken"));
        }

        User admin = User.builder()
                .username(username.trim())
                .passwordHash(passwordEncoder.encode(password))
                .fullName(fullName != null ? fullName.trim() : username.trim())
                .email(email != null && !email.isBlank() ? email.trim() : null)
                .role("ADMIN")
                .isActive(true)
                .build();

        userRepository.save(admin);

        return ResponseEntity.ok(Map.of(
            "message", "Administrator account created successfully. Full system ownership granted. Registration is now locked.",
            "username", admin.getUsername(),
            "role", admin.getRole(),
            "locked", true
        ));
    }

    /** GET /api/setup/status — check whether setup is needed and whether registration is locked */
    @GetMapping("/status")
    public ResponseEntity<?> setupStatus() {
        long adminCount = userRepository.countByRole("ADMIN");
        boolean locked = adminCount > 0;
        return ResponseEntity.ok(Map.of(
            "setupRequired", !locked,
            "registrationLocked", locked,
            "adminCount", adminCount
        ));
    }
}
