package ke.smartshop.service;

import ke.smartshop.entity.Tenant;
import ke.smartshop.entity.User;
import ke.smartshop.repository.UserRepository;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

import java.util.Optional;

@Service
public class TenantResolverService {

    private final UserRepository userRepository;

    public TenantResolverService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public Optional<User> getCallerUser(Authentication auth) {
        if (auth == null || auth.getName() == null) {
            return Optional.empty();
        }
        return userRepository.findByUsernameIgnoreCase(auth.getName());
    }

    public Optional<Tenant> getCallerTenant(Authentication auth) {
        return getCallerUser(auth).map(user -> user.getTenant());
    }

    public Long resolveTenantId(Authentication auth) {
        return getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);
    }

    public boolean isSuperAdmin(Authentication auth) {
        return getCallerUser(auth)
                .map(u -> "SUPER_ADMIN".equalsIgnoreCase(u.getRole()))
                .orElse(false);
    }

    public boolean isShopAdminOrOwner(Authentication auth) {
        return getCallerUser(auth)
                .map(u -> "SUPER_ADMIN".equalsIgnoreCase(u.getRole()) || "ADMIN".equalsIgnoreCase(u.getRole()))
                .orElse(false);
    }

    public boolean hasPermission(Authentication auth, String permission) {
        return getCallerUser(auth)
                .map(u -> u.hasPermission(permission))
                .orElse(false);
    }

    public boolean canAccessTenant(Authentication auth, Long tenantId) {
        if (tenantId == null) return true;
        if (isSuperAdmin(auth)) return true;
        return getCallerTenant(auth)
                .map(t -> t.getId().equals(tenantId))
                .orElse(false);
    }
}
