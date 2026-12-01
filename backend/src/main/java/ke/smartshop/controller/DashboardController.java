package ke.smartshop.controller;

import ke.smartshop.entity.Product;
import ke.smartshop.repository.ProductRepository;
import ke.smartshop.repository.SaleRepository;
import ke.smartshop.service.TenantResolverService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final ProductRepository productRepository;
    private final SaleRepository saleRepository;
    private final TenantResolverService tenantResolver;

    public DashboardController(ProductRepository productRepository, 
                               SaleRepository saleRepository,
                               TenantResolverService tenantResolver) {
        this.productRepository = productRepository;
        this.saleRepository = saleRepository;
        this.tenantResolver = tenantResolver;
    }

    @GetMapping("/metrics")
    public ResponseEntity<Map<String, Object>> getMetrics(Authentication auth) {
        Long tenantId = tenantResolver.resolveTenantId(auth);

        List<Product> products = tenantId != null ?
                productRepository.findByTenantId(tenantId) :
                productRepository.findAll();

        int totalProducts = products.size();
        int totalRemainingQty = products.stream()
                .mapToInt(p -> p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0)
                .sum();

        BigDecimal totalStockValue = products.stream()
                .map(product -> product.getTotalRemainingValue())
                .reduce(BigDecimal.ZERO, (total, value) -> total.add(value));

        List<Product> lowStockList = tenantId != null ?
                productRepository.findLowStockProductsByTenant(tenantId) :
                productRepository.findLowStockProducts();

        List<Product> soldOutList = tenantId != null ?
                productRepository.findByTenantIdAndRemainingQuantity(tenantId, 0) :
                productRepository.findByRemainingQuantity(0);

        java.time.LocalDate today = java.time.LocalDate.now();
        java.time.LocalDateTime startOfDay = today.atStartOfDay();
        java.time.LocalDateTime endOfDay = today.atTime(java.time.LocalTime.MAX);

        BigDecimal todaySales = saleRepository.getSalesTotalBetweenAndTenant(startOfDay, endOfDay, tenantId);
        if (todaySales == null) {
            todaySales = BigDecimal.ZERO;
        }

        Map<String, Object> metrics = new HashMap<>();
        metrics.put("totalProducts", totalProducts);
        metrics.put("totalRemainingQuantity", totalRemainingQty);
        metrics.put("totalStockValue", totalStockValue);
        metrics.put("todaySalesAmount", todaySales);
        metrics.put("lowStockCount", lowStockList.size());
        metrics.put("soldOutCount", soldOutList.size());

        return ResponseEntity.ok(metrics);
    }
}
