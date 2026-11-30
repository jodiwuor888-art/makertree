package ke.smartshop.repository;

import ke.smartshop.entity.CustomerMoney;
import ke.smartshop.entity.CustomerMoneyCollection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerMoneyCollectionRepository extends JpaRepository<CustomerMoneyCollection, Long> {

    Optional<CustomerMoneyCollection> findByReceiptNumber(String receiptNumber);

    List<CustomerMoneyCollection> findByCustomerMoneyOrderByCollectionDateDesc(CustomerMoney customerMoney);

    @Query("SELECT cmc FROM CustomerMoneyCollection cmc WHERE (:tenantId IS NULL OR cmc.tenant.id = :tenantId) ORDER BY cmc.collectionDate DESC")
    List<CustomerMoneyCollection> findByTenantOrderDesc(@Param("tenantId") Long tenantId);

    @Query("SELECT COALESCE(SUM(cmc.amountCollected), 0) FROM CustomerMoneyCollection cmc " +
           "WHERE (:tenantId IS NULL OR cmc.tenant.id = :tenantId) AND cmc.collectionDate >= :start AND cmc.collectionDate <= :end")
    BigDecimal sumAmountCollectedBetween(
            @Param("tenantId") Long tenantId,
            @Param("start") LocalDateTime start,
            @Param("end") LocalDateTime end
    );

    @Query("SELECT cmc FROM CustomerMoneyCollection cmc WHERE (:tenantId IS NULL OR cmc.tenant.id = :tenantId) " +
           "AND cmc.collectionDate >= :start AND cmc.collectionDate <= :end " +
           "ORDER BY cmc.collectionDate DESC")
    List<CustomerMoneyCollection> findCollectionsBetween(
            @Param("tenantId") Long tenantId,
            @Param("start") LocalDateTime start,
            @Param("end") LocalDateTime end
    );
}
