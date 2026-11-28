package ke.smartshop.controller;

import ke.smartshop.entity.Product;
import ke.smartshop.repository.ProductRepository;
import ke.smartshop.repository.SaleRepository;
import org.springframework.http.ResponseEntity;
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

    public DashboardController(ProductRepository productRepository, SaleRepository saleRepository) {
        this.productRepository = productRepository;
        this.saleRepository = saleRepository;
    }

    @GetMapping("/metrics")
    public ResponseEntity<Map<String, Object>> getMetrics() {
        List<Product> allProducts = productRepository.findAll();

        int totalProducts = allProducts.size();
        int totalRemainingQty = allProducts.stream()
                .mapToInt(p -> p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0)
                .sum();

        BigDecimal totalStockValue = allProducts.stream()
                .map(Product::getTotalRemainingValue)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<Product> lowStockList = productRepository.findLowStockProducts();
        List<Product> soldOutList = productRepository.findByRemainingQuantity(0);

        java.time.LocalDate today = java.time.LocalDate.now();
        java.time.LocalDateTime startOfDay = today.atStartOfDay();
        java.time.LocalDateTime endOfDay = today.atTime(java.time.LocalTime.MAX);

        BigDecimal todaySales = saleRepository.getSalesTotalBetween(startOfDay, endOfDay);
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
