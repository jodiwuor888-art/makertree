package ke.smartshop.repository;

import ke.smartshop.entity.Tenant;
import ke.smartshop.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByUsername(String username);
    Optional<User> findByUsernameIgnoreCase(String username);
    Optional<User> findByEmail(String email);
    Optional<User> findByEmailIgnoreCase(String email);
    boolean existsByUsername(String username);
    boolean existsByEmail(String email);
    long countByRole(String role);
    Optional<User> findFirstByRoleOrderByIdAsc(String role);
    List<User> findByRole(String role);

    List<User> findByTenant(Tenant tenant);
    List<User> findByTenantId(Long tenantId);
    List<User> findByTenantOrderByCreatedAtDesc(Tenant tenant);
    long countByTenantAndRoleIn(Tenant tenant, Collection<String> roles);
    long countByTenantIdAndRoleIn(Long tenantId, Collection<String> roles);
    long countByTenant(Tenant tenant);
}
