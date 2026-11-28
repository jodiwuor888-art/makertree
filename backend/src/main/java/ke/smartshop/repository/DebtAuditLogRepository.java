package ke.smartshop.repository;

import ke.smartshop.entity.DebtAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface DebtAuditLogRepository extends JpaRepository<DebtAuditLog, Long> {

    List<DebtAuditLog> findByDebtIdOrderByCreatedAtDesc(Long debtId);

    List<DebtAuditLog> findByDebtorIdOrderByCreatedAtDesc(Long debtorId);

    List<DebtAuditLog> findAllByOrderByCreatedAtDesc();
}
