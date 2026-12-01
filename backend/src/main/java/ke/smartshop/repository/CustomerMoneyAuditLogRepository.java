package ke.smartshop.repository;

import ke.smartshop.entity.CustomerMoney;
import ke.smartshop.entity.CustomerMoneyAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CustomerMoneyAuditLogRepository extends JpaRepository<CustomerMoneyAuditLog, Long> {

    List<CustomerMoneyAuditLog> findByCustomerMoneyOrderByPerformedAtDesc(CustomerMoney customerMoney);

    List<CustomerMoneyAuditLog> findTop50ByOrderByPerformedAtDesc();
}
