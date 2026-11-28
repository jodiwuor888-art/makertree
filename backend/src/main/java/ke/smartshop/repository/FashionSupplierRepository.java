package ke.smartshop.repository;

import ke.smartshop.entity.FashionSupplier;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface FashionSupplierRepository extends JpaRepository<FashionSupplier, Long> {
    List<FashionSupplier> findByIsActiveTrueOrderByNameAsc();
}
