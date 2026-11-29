package ke.smartshop.service;

import ke.smartshop.entity.User;
import ke.smartshop.repository.UserRepository;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.*;
import org.springframework.stereotype.Service;
import java.util.List;

@Service
public class UserDetailsServiceImpl implements UserDetailsService {

    private final UserRepository userRepository;

    public UserDetailsServiceImpl(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        if (username == null || username.isBlank()) {
            throw new UsernameNotFoundException("Username cannot be empty");
        }

        String query = username.trim();
        User user = userRepository.findByUsernameIgnoreCase(query)
                .or(() -> userRepository.findByEmailIgnoreCase(query))
                .or(() -> {
                    if (query.equalsIgnoreCase("admin")) {
                        return userRepository.findFirstByRoleOrderByIdAsc("ADMIN");
                    }
                    return java.util.Optional.empty();
                })
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + username));

        // Active/suspended check moved to AuthController.login() to allow more descriptive error handling.
        // JwtAuthFilter also uses this, so we must still block truly disabled accounts.
        if (user.getIsActive() != null && !user.getIsActive()) {
            throw new UsernameNotFoundException("User account is disabled: " + username);
        }

        List<SimpleGrantedAuthority> authorities = new java.util.ArrayList<>();
        authorities.add(new SimpleGrantedAuthority("ROLE_" + user.getRole()));
        if ("SUPER_ADMIN".equalsIgnoreCase(user.getRole())) {
            authorities.add(new SimpleGrantedAuthority("ROLE_ADMIN"));
        }
        if (user.getPermissions() != null && !user.getPermissions().isBlank()) {
            for (String p : user.getPermissions().split(",")) {
                String trimmed = p.trim().toUpperCase();
                if (!trimmed.isEmpty()) {
                    authorities.add(new SimpleGrantedAuthority("PERM_" + trimmed));
                }
            }
        }

        return new org.springframework.security.core.userdetails.User(
                user.getUsername(),
                user.getPasswordHash(),
                authorities
        );
    }
}
