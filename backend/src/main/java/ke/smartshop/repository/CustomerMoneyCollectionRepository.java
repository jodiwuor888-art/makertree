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

    Optional<CustomerMoneyCollection> findByIdempotencyKey(String idempotencyKey);

    boolean existsByReceiptNumber(String receiptNumber);

    List<CustomerMoneyCollection> findByCustomerMoneyOrderByCollectionDateDesc(CustomerMoney customerMoney);

    List<CustomerMoneyCollection> findAllByOrderByCollectionDateDesc();

    List<CustomerMoneyCollection> findByTenantIdOrderByCollectionDateDesc(Long tenantId);

    List<CustomerMoneyCollection> findByCollectionDateBetweenOrderByCollectionDateDesc(LocalDateTime start, LocalDateTime end);

    List<CustomerMoneyCollection> findByTenantIdAndCollectionDateBetweenOrderByCollectionDateDesc(Long tenantId, LocalDateTime start, LocalDateTime end);

    @Query("SELECT COALESCE(SUM(cmc.amountCollected), 0) FROM CustomerMoneyCollection cmc " +
           "WHERE cmc.collectionDate >= :start AND cmc.collectionDate <= :end")
    BigDecimal sumAllAmountCollectedBetween(@Param("start") LocalDateTime start, @Param("end") LocalDateTime end);

    @Query("SELECT COALESCE(SUM(cmc.amountCollected), 0) FROM CustomerMoneyCollection cmc " +
           "WHERE cmc.tenant.id = :tenantId AND cmc.collectionDate >= :start AND cmc.collectionDate <= :end")
    BigDecimal sumTenantAmountCollectedBetween(
            @Param("tenantId") Long tenantId,
            @Param("start") LocalDateTime start,
            @Param("end") LocalDateTime end
    );
}
