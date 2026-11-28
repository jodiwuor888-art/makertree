package ke.smartshop.controller;

import ke.smartshop.constant.Permissions;
import ke.smartshop.entity.AdminSubscription;
import ke.smartshop.entity.Tenant;
import ke.smartshop.entity.User;
import ke.smartshop.repository.AdminSubscriptionRepository;
import ke.smartshop.repository.AuditLogRepository;
import ke.smartshop.repository.UserRepository;
import ke.smartshop.service.SubscriptionService;
import ke.smartshop.service.TenantResolverService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TenantResolverService tenantResolver;
    private final AdminSubscriptionRepository subscriptionRepository;
    private final SubscriptionService subscriptionService;
    private final AuditLogRepository auditLogRepository;

    public UserController(UserRepository userRepository,
                          PasswordEncoder passwordEncoder,
                          TenantResolverService tenantResolver,
                          AdminSubscriptionRepository subscriptionRepository,
                          SubscriptionService subscriptionService,
                          AuditLogRepository auditLogRepository) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.tenantResolver = tenantResolver;
        this.subscriptionRepository = subscriptionRepository;
        this.subscriptionService = subscriptionService;
        this.auditLogRepository = auditLogRepository;
    }

    /** GET /api/users - List users for the current shop (Admin only) */
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<List<Map<String, Object>>> getAllUsers(Authentication auth) {
        List<User> users;
        if (tenantResolver.isSuperAdmin(auth)) {
            users = userRepository.findAll();
        } else {
            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);
            if (tenant != null) {
                users = userRepository.findByTenantOrderByCreatedAtDesc(tenant);
            } else {
                users = userRepository.findAll();
            }
        }

        List<Map<String, Object>> response = users.stream().map(this::toMap).collect(Collectors.toList());
        return ResponseEntity.ok(response);
    }

    /** GET /api/users/seat-usage — Live administrator seat usage for current shop */
    @GetMapping("/seat-usage")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<?> getSeatUsage(Authentication auth) {
        Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);
        if (tenant == null) {
            return ResponseEntity.ok(Map.of(
                "usedSeats", 1,
                "maxSeats", 10,
                "extraSeats", 0,
                "seatPriceKes", BigDecimal.valueOf(100.00),
                "canAddMore", true
            ));
        }

        long adminCount = userRepository.countByTenantAndRoleIn(tenant, List.of("ADMIN", "JUNIOR_ADMIN"));
        AdminSubscription sub = subscriptionRepository.findByTenant(tenant).orElse(null);

        int maxSeats = 2; // Default 2 admin seats
        int extraSeats = 0;
        BigDecimal seatPrice = BigDecimal.valueOf(100.00);

        if (sub != null) {
            sub = subscriptionService.refreshSubscriptionStatus(sub);
            maxSeats = sub.getMaxAllowedAdminSeats();
            extraSeats = sub.getExtraAdminSeats();
            seatPrice = sub.getSeatPriceKes();
        }

        boolean canAddMore = adminCount < maxSeats;

        return ResponseEntity.ok(Map.of(
            "usedSeats", adminCount,
            "maxSeats", maxSeats,
            "extraSeats", extraSeats,
            "seatPriceKes", seatPrice,
            "canAddMore", canAddMore,
            "shopName", tenant.getName()
        ));
    }

    /** GET /api/users/permissions-list — Metadata for UI permission checkboxes */
    @GetMapping("/permissions-list")
    public ResponseEntity<?> getPermissionsList() {
        return ResponseEntity.ok(Permissions.ALL_GROUPED_PERMISSIONS);
    }

    /** POST /api/users - Create new staff/Junior Admin account with seat verification and permissions */
    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<?> createUser(@RequestBody Map<String, Object> body, Authentication auth) {
        String username = (String) body.get("username");
        String password = (String) body.get("password");
        String fullName = (String) body.get("fullName");
        String email = (String) body.get("email");
        String phone = (String) body.get("phoneNumber");
        String role = (String) body.get("role");
        String permissions = (String) body.get("permissions");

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

        String targetRole = "CASHIER";
        if (role != null) {
            String r = role.trim().toUpperCase();
            if (r.equals("ADMIN") || r.equals("JUNIOR_ADMIN")) {
                targetRole = r;
            }
        }

        Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(null);

        // Administrator Seat Limit Validation
        if (targetRole.equals("ADMIN") || targetRole.equals("JUNIOR_ADMIN")) {
            if (tenant != null) {
                long currentAdmins = userRepository.countByTenantAndRoleIn(tenant, List.of("ADMIN", "JUNIOR_ADMIN"));
                AdminSubscription sub = subscriptionRepository.findByTenant(tenant).orElse(null);
                int maxAllowed = sub != null ? sub.getMaxAllowedAdminSeats() : 2;

                if (currentAdmins >= maxAllowed) {
                    return ResponseEntity.badRequest().body(Map.of(
                        "error", String.format("Administrator limit reached (%d of %d seats used). Please upgrade your subscription plan or purchase extra administrator seats in Shop Settings.", currentAdmins, maxAllowed),
                        "seatLimitReached", true,
                        "usedSeats", currentAdmins,
                        "maxSeats", maxAllowed
                    ));
                }
            }
        }

        User newUser = User.builder()
                .username(username.trim())
                .passwordHash(passwordEncoder.encode(password))
                .fullName(fullName != null && !fullName.isBlank() ? fullName.trim() : username.trim())
                .email(email != null && !email.isBlank() ? email.trim() : null)
                .role(targetRole)
                .tenant(tenant)
                .permissions(permissions != null ? permissions.trim() : "")
                .isActive(true)
                .isSuspended(false)
                .build();

        if (phone != null && !phone.isBlank()) {
            newUser.setPhoneNumber(phone.trim());
        }
        newUser.setInvitedBy(auth != null ? auth.getName() : "ADMIN");

        userRepository.save(newUser);

        // Security Audit
        try {
            ke.smartshop.entity.AuditLog audit = new ke.smartshop.entity.AuditLog();
            audit.setAction("STAFF_CREATED");
            audit.setPerformedByUsername(auth != null ? auth.getName() : "ADMIN");
            audit.setDetails(String.format("Added %s user '%s' for shop '%s'", targetRole, newUser.getUsername(), tenant != null ? tenant.getName() : "Platform"));
            auditLogRepository.save(audit);
        } catch (Exception ignored) {}

        return ResponseEntity.ok(Map.of(
            "message", targetRole + " account created successfully.",
            "user", toMap(newUser)
        ));
    }

    /** PUT /api/users/{id}/permissions - Update granular permissions for a Junior Admin */
    @PutMapping("/{id}/permissions")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<?> updatePermissions(@PathVariable Long id, @RequestBody Map<String, String> body, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        // Enforce tenant boundary
        if (!tenantResolver.canAccessTenant(auth, user.getTenant() != null ? user.getTenant().getId() : null)) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: cannot modify users from another shop."));
        }

        String permissions = body.get("permissions");
        user.setPermissions(permissions != null ? permissions.trim() : "");
        userRepository.save(user);

        return ResponseEntity.ok(Map.of(
            "message", "Permissions updated successfully for " + user.getUsername(),
            "permissions", user.getPermissions()
        ));
    }

    /** PUT /api/users/{id}/toggle-suspend - Suspend or reactivate staff member */
    @PutMapping("/{id}/toggle-suspend")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<?> toggleSuspend(@PathVariable Long id, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        if (!tenantResolver.canAccessTenant(auth, user.getTenant() != null ? user.getTenant().getId() : null)) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied."));
        }

        boolean willSuspend = !user.getIsSuspended();
        user.setIsSuspended(willSuspend);
        userRepository.save(user);

        return ResponseEntity.ok(Map.of(
            "id", user.getId(),
            "isSuspended", user.getIsSuspended(),
            "message", "User " + user.getUsername() + " has been " + (willSuspend ? "suspended" : "reactivated") + "."
        ));
    }

    /** PUT /api/users/{id}/toggle-status - Toggle active/deactive */
    @PutMapping("/{id}/toggle-status")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<?> toggleUserStatus(@PathVariable Long id, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found with id: " + id));

        if (!tenantResolver.canAccessTenant(auth, user.getTenant() != null ? user.getTenant().getId() : null)) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied."));
        }

        user.setIsActive(!user.getIsActive());
        userRepository.save(user);

        return ResponseEntity.ok(Map.of(
            "id", user.getId(),
            "isActive", user.getIsActive(),
            "message", "User " + user.getUsername() + " status updated to " + (user.getIsActive() ? "active" : "inactive")
        ));
    }

    /** DELETE /api/users/{id} - Remove employee */
    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    public ResponseEntity<?> deleteUser(@PathVariable Long id, Authentication auth) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("User not found: " + id));

        if (!tenantResolver.canAccessTenant(auth, user.getTenant() != null ? user.getTenant().getId() : null)) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied."));
        }

        if ("SUPER_ADMIN".equalsIgnoreCase(user.getRole())) {
            return ResponseEntity.badRequest().body(Map.of("error", "Cannot delete Master Super Admin accounts."));
        }

        String username = user.getUsername();
        userRepository.delete(user);

        return ResponseEntity.ok(Map.of("message", "Staff account '" + username + "' deleted successfully."));
    }

    private Map<String, Object> toMap(User u) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", u.getId());
        map.put("username", u.getUsername());
        map.put("fullName", u.getFullName() != null ? u.getFullName() : u.getUsername());
        map.put("email", u.getEmail() != null ? u.getEmail() : "");
        map.put("phoneNumber", u.getPhoneNumber() != null ? u.getPhoneNumber() : "");
        map.put("role", u.getRole());
        map.put("permissions", u.getPermissions() != null ? u.getPermissions() : "");
        map.put("isActive", u.getIsActive() != null ? u.getIsActive() : true);
        map.put("isSuspended", u.getIsSuspended() != null ? u.getIsSuspended() : false);
        map.put("shopName", u.getTenant() != null ? u.getTenant().getName() : "—");
        map.put("tenantCode", u.getTenant() != null ? u.getTenant().getTenantCode() : "—");
        map.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);
        return map;
    }
}
