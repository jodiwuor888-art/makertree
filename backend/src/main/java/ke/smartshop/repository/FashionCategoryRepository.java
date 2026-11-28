package ke.smartshop.repository;

import ke.smartshop.entity.FashionCategory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface FashionCategoryRepository extends JpaRepository<FashionCategory, Long> {
    Optional<FashionCategory> findByNameIgnoreCase(String name);
    List<FashionCategory> findByIsActiveTrueOrderByNameAsc();
}
