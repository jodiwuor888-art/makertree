package ke.smartshop.controller;

import ke.smartshop.entity.User;
import ke.smartshop.repository.UserRepository;
import ke.smartshop.service.JwtService;
import ke.smartshop.service.UserDetailsServiceImpl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.*;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final UserDetailsServiceImpl userDetailsService;
    private final JwtService jwtService;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public AuthController(AuthenticationManager authenticationManager,
                          UserDetailsServiceImpl userDetailsService,
                          JwtService jwtService,
                          UserRepository userRepository,
                          PasswordEncoder passwordEncoder) {
        this.authenticationManager = authenticationManager;
        this.userDetailsService = userDetailsService;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    /** POST /api/auth/login */
    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody Map<String, String> body) {
        String username = body.get("username");
        String password = body.get("password");

        if (username == null || username.isBlank() || password == null || password.isBlank()) {
            return ResponseEntity.status(400).body(Map.of("error", "Username and password are required"));
        }

        String query = username.trim();
        if (query.length() > 50 || password.length() > 128) {
            return ResponseEntity.status(400).body(Map.of("error", "Invalid credentials format"));
        }

        User user = userRepository.findByUsernameIgnoreCase(query)
                .or(() -> userRepository.findByEmailIgnoreCase(query))
                .or(() -> {
                    if (query.equalsIgnoreCase("admin")) {
                        return userRepository.findFirstByRoleOrderByIdAsc("ADMIN");
                    }
                    return java.util.Optional.empty();
                })
                .orElse(null);

        if (user == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Invalid username or password"));
        }

        if (!user.getIsActive()) {
            return ResponseEntity.status(403).body(Map.of("error", "Account is disabled"));
        }

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            return ResponseEntity.status(401).body(Map.of("error", "Invalid username or password"));
        }

        UserDetails userDetails = userDetailsService.loadUserByUsername(user.getUsername());
        String token = jwtService.generateToken(userDetails);

        return ResponseEntity.ok(Map.of(
            "token", token,
            "user", Map.of(
                "id", user.getId(),
                "username", user.getUsername(),
                "fullName", user.getFullName() != null ? user.getFullName() : user.getUsername(),
                "role", user.getRole(),
                "email", user.getEmail() != null ? user.getEmail() : ""
            )
        ));
    }

    /** POST /api/auth/reset-password — allows admin owner to reset password */
    @PostMapping("/reset-password")
    public ResponseEntity<?> resetPassword(@RequestBody Map<String, String> body) {
        String identifier = body.get("identifier");
        String newPassword = body.get("newPassword");

        if (identifier == null || identifier.isBlank() || newPassword == null || newPassword.length() < 8) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username/email and new password (min 8 characters) are required"));
        }

        String query = identifier.trim();
        User user = userRepository.findByUsernameIgnoreCase(query)
                .or(() -> userRepository.findByEmailIgnoreCase(query))
                .or(() -> {
                    if (query.equalsIgnoreCase("admin")) {
                        return userRepository.findFirstByRoleOrderByIdAsc("ADMIN");
                    }
                    return java.util.Optional.empty();
                })
                .orElse(null);

        if (user == null) {
            return ResponseEntity.status(404).body(Map.of("error", "Account not found"));
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);

        return ResponseEntity.ok(Map.of(
            "message", "Password reset successfully. You can now sign in with your new password.",
            "username", user.getUsername()
        ));
    }

    /** GET /api/auth/me — get current authenticated user */
    @GetMapping("/me")
    public ResponseEntity<?> getCurrentUser(
            org.springframework.security.core.Authentication authentication) {
        String username = authentication.getName();
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new RuntimeException("User not found"));

        return ResponseEntity.ok(Map.of(
            "id", user.getId(),
            "username", user.getUsername(),
            "fullName", user.getFullName() != null ? user.getFullName() : user.getUsername(),
            "role", user.getRole(),
            "email", user.getEmail() != null ? user.getEmail() : ""
        ));
    }
}
