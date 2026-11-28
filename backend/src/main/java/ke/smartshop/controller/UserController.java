package ke.smartshop.controller;

import ke.smartshop.entity.User;
import ke.smartshop.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public UserController(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    /** GET /api/users - List all users (Admin only) */
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<Map<String, Object>>> getAllUsers() {
        List<User> users = userRepository.findAll();
        List<Map<String, Object>> response = users.stream().map(this::toMap).collect(Collectors.toList());
        return ResponseEntity.ok(response);
    }

    /** POST /api/users - Create new cashier or admin account (Admin only) */
    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> createUser(@RequestBody Map<String, String> body) {
        String username = body.get("username");
        String password = body.get("password");
        String fullName = body.get("fullName");
        String email = body.get("email");
        String role = body.get("role");

        if (username == null || username.isBlank() || password == null || password.length() < 6) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Username and password (min 6 characters) are required."
            ));
        }

        if (userRepository.existsByUsername(username.trim())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Username is already in use."));
        }

        if (email != null && !email.isBlank() && userRepository.existsByEmail(email.trim())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Email is already registered."));
        }

        String targetRole = (role != null && role.equalsIgnoreCase("ADMIN")) ? "ADMIN" : "CASHIER";

        User newUser = User.builder()
                .username(username.trim())
                .passwordHash(passwordEncoder.encode(password))
                .fullName(fullName != null && !fullName.isBlank() ? fullName.trim() : username.trim())
                .email(email != null ? email.trim() : null)
                .role(targetRole)
                .isActive(true)
                .build();

        userRepository.save(newUser);

        return ResponseEntity.ok(Map.of(
            "message", targetRole + " account created successfully.",
            "user", toMap(newUser)
        ));
    }

    /** PUT /api/users/{id}/toggle-status - Toggle active/deactive (Admin only) */
    @PutMapping("/{id}/toggle-status")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> toggleUserStatus(@PathVariable Long id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found with id: " + id));

        user.setIsActive(!user.getIsActive());
        userRepository.save(user);

        return ResponseEntity.ok(Map.of(
            "id", user.getId(),
            "isActive", user.getIsActive(),
            "message", "User " + user.getUsername() + " status updated to " + (user.getIsActive() ? "active" : "inactive")
        ));
    }

    private Map<String, Object> toMap(User u) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", u.getId());
        map.put("username", u.getUsername());
        map.put("fullName", u.getFullName() != null ? u.getFullName() : u.getUsername());
        map.put("email", u.getEmail() != null ? u.getEmail() : "");
        map.put("role", u.getRole());
        map.put("isActive", u.getIsActive() != null ? u.getIsActive() : true);
        map.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);
        return map;
    }
}
