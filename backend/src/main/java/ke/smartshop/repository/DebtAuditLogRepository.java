package ke.smartshop.repository;

import ke.smartshop.entity.DebtAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface DebtAuditLogRepository extends JpaRepository<DebtAuditLog, Long> {

    List<DebtAuditLog> findByDebtIdOrderByCreatedAtDesc(Long debtId);

    List<DebtAuditLog> findByDebtorIdOrderByCreatedAtDesc(Long debtorId);

    List<DebtAuditLog> findAllByOrderByCreatedAtDesc();
}
