package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/sales")
public class SaleController {

    private final SaleRepository saleRepository;
    private final ProductRepository productRepository;
    private final StockMovementRepository movementRepository;
    private final UserRepository userRepository;
    private final ke.smartshop.service.TenantResolverService tenantResolver;

    public SaleController(SaleRepository saleRepository,
                          ProductRepository productRepository,
                          StockMovementRepository movementRepository,
                          UserRepository userRepository,
                          ke.smartshop.service.TenantResolverService tenantResolver) {
        this.saleRepository = saleRepository;
        this.productRepository = productRepository;
        this.movementRepository = movementRepository;
        this.userRepository = userRepository;
        this.tenantResolver = tenantResolver;
    }

    // ---- GET all sales ----
    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getAllSales(Authentication auth) {
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(Tenant::getId).orElse(null);

        List<Sale> sales;
        if (callerTenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            sales = saleRepository.findByTenantIdAndIsReversedFalseOrderByCreatedAtDesc(callerTenantId);
        } else {
            sales = saleRepository.findAll().stream()
                    .sorted(Comparator.comparing(Sale::getCreatedAt).reversed())
                    .collect(Collectors.toList());
        }

        return ResponseEntity.ok(sales.stream()
                .map(this::toMap)
                .collect(Collectors.toList()));
    }

    // ---- GET today's sales total ----
    @GetMapping("/today-total")
    public ResponseEntity<Map<String, Object>> todayTotal(Authentication auth) {
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(Tenant::getId).orElse(null);
        java.time.LocalDate today = java.time.LocalDate.now();
        BigDecimal total = saleRepository.getSalesTotalBetweenAndTenant(
                today.atStartOfDay(),
                today.atTime(java.time.LocalTime.MAX),
                tenantResolver.isSuperAdmin(auth) ? null : callerTenantId
        );
        return ResponseEntity.ok(Map.of("todayTotal", total != null ? total : BigDecimal.ZERO));
    }

    // ---- POST record a sale ----
    @PostMapping
    public ResponseEntity<?> recordSale(@RequestBody Map<String, Object> body, Authentication auth) {
        Long productId = getLong(body, "productId");
        if (productId == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Valid productId is required"));
        }

        int qty = getInt(body, "quantitySold");
        if (qty <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Quantity sold must be greater than zero"));
        }

        String rawPayment = (String) body.getOrDefault("paymentMethod", "CASH");
        String paymentMethod = (rawPayment != null && !rawPayment.isBlank()) ? rawPayment.trim().toUpperCase() : "CASH";
        if (paymentMethod.length() > 30) paymentMethod = paymentMethod.substring(0, 30);

        String notes = (String) body.get("notes");
        if (notes != null && notes.length() > 500) {
            notes = notes.substring(0, 500);
        }

        Product product = productRepository.findById(productId).orElse(null);
        if (product == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Product not found"));
        }

        if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        double conversionFactor = 1.0;
        if (body.get("conversionFactor") instanceof Number n) {
            conversionFactor = n.doubleValue();
        }
        if (conversionFactor <= 0) conversionFactor = 1.0;

        String unitName = (String) body.get("unitName");
        if (unitName == null || unitName.isBlank()) {
            unitName = product.getBaseUnit();
        }

        BigDecimal sellingPrice = null;
        if (body.get("unitPrice") instanceof Number n) {
            sellingPrice = BigDecimal.valueOf(n.doubleValue());
        } else if (body.get("unitPrice") instanceof String s && !s.isBlank()) {
            try { sellingPrice = new BigDecimal(s.trim()); } catch (Exception ignored) {}
        }
        if (sellingPrice == null || sellingPrice.compareTo(BigDecimal.ZERO) <= 0) {
            sellingPrice = product.getUnitPrice();
        }

        int baseUnitsToDeduct = (int) Math.round(qty * conversionFactor);
        if (baseUnitsToDeduct <= 0) baseUnitsToDeduct = qty;

        if (product.getRemainingQuantity() < baseUnitsToDeduct) {
            return ResponseEntity.badRequest().body(Map.of(
                "error", "Insufficient stock. Selling " + qty + " " + unitName + 
                         " requires " + baseUnitsToDeduct + " " + product.getBaseUnit() + "(s), but only " + 
                         product.getRemainingQuantity() + " " + product.getBaseUnit() + "(s) available in stock."
            ));
        }

        User cashier = auth != null ? userRepository.findByUsername(auth.getName()).orElse(null) : null;
        Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(product.getTenant());

        // Generate receipt number
        String receiptNo = generateReceiptNo();
        BigDecimal totalAmount = sellingPrice.multiply(BigDecimal.valueOf(qty));

        Sale sale = Sale.builder()
                .receiptNo(receiptNo)
                .product(product)
                .quantitySold(qty)
                .unitPrice(sellingPrice)
                .totalAmount(totalAmount)
                .unitName(unitName)
                .conversionFactor(conversionFactor)
                .baseUnitsDeducted(baseUnitsToDeduct)
                .paymentMethod(paymentMethod.toUpperCase())
                .cashier(cashier)
                .isReversed(false)
                .notes(notes)
                .build();
        sale.setTenant(tenant);

        int previousQty = product.getRemainingQuantity();
        product.setRemainingQuantity(previousQty - baseUnitsToDeduct);
        productRepository.save(product);

        Sale saved = saleRepository.save(sale);

        // Record SALE movement with accurate base units deduction
        StockMovement movement = StockMovement.builder()
                .product(product)
                .movementType(StockMovement.MovementType.SALE)
                .quantityChange(-baseUnitsToDeduct)
                .previousQty(previousQty)
                .newQty(product.getRemainingQuantity())
                .referenceId(saved.getId())
                .reason("Sale — Receipt: " + receiptNo + " [" + qty + " " + unitName + " = " + baseUnitsToDeduct + " " + product.getBaseUnit() + "]")
                .performedBy(cashier)
                .build();
        movement.setTenant(tenant);
        movementRepository.save(movement);

        return ResponseEntity.ok(toMap(saved));
    }

    // ---- POST reverse a sale (Admin only) ----
    @PostMapping("/{id}/reverse")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> reverseSale(
            @PathVariable Long id,
            @RequestBody Map<String, String> body,
            Authentication auth) {

        Sale sale = saleRepository.findById(id)
                .orElseThrow(() -> new RuntimeException("Sale not found"));

        if (sale.getTenant() != null && !tenantResolver.canAccessTenant(auth, sale.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: sale record belongs to another store"));
        }

        if (sale.getIsReversed()) {
            return ResponseEntity.badRequest().body(Map.of("error", "This sale has already been reversed"));
        }

        String reason = body.get("reason");
        if (reason == null || reason.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Reversal reason is required"));
        }

        User admin = userRepository.findByUsername(auth.getName()).orElse(null);

        int restoredQty = sale.getBaseUnitsDeducted() != null ? sale.getBaseUnitsDeducted() : 
                (int) Math.round(sale.getQuantitySold() * (sale.getConversionFactor() != null ? sale.getConversionFactor() : 1.0));
        if (restoredQty <= 0) restoredQty = sale.getQuantitySold();

        // Restore stock
        Product product = sale.getProduct();
        int previousQty = product.getRemainingQuantity();
        product.setRemainingQuantity(previousQty + restoredQty);
        productRepository.save(product);

        // Mark sale as reversed
        sale.setIsReversed(true);
        sale.setReversedBy(admin);
        sale.setReversalReason(reason);
        sale.setReversedAt(LocalDateTime.now());
        saleRepository.save(sale);

        // Record SALE_REVERSAL movement
        movementRepository.save(StockMovement.builder()
                .product(product)
                .movementType(StockMovement.MovementType.SALE_REVERSAL)
                .quantityChange(restoredQty)
                .previousQty(previousQty)
                .newQty(product.getRemainingQuantity())
                .referenceId(sale.getId())
                .reason("Sale reversal — " + reason)
                .performedBy(admin)
                .build());

        return ResponseEntity.ok(toMap(sale));
    }

    private String generateReceiptNo() {
        String date = java.time.LocalDate.now().toString().replace("-", "");
        String random = String.format("%04d", (int)(Math.random() * 10000));
        return "REC-" + date + "-" + random;
    }

    private Map<String, Object> toMap(Sale s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("receiptNo", s.getReceiptNo());
        m.put("productId", s.getProduct().getId());
        m.put("productName", s.getProduct().getName());
        m.put("quantitySold", s.getQuantitySold());
        m.put("unitPrice", s.getUnitPrice());
        m.put("totalAmount", s.getTotalAmount());
        m.put("unitName", s.getUnitName());
        m.put("conversionFactor", s.getConversionFactor());
        m.put("baseUnitsDeducted", s.getBaseUnitsDeducted());
        m.put("paymentMethod", s.getPaymentMethod());
        m.put("cashier", s.getCashier() != null ? s.getCashier().getFullName() : "Unknown");
        m.put("isReversed", s.getIsReversed());
        m.put("reversalReason", s.getReversalReason());
        m.put("reversedAt", s.getReversedAt() != null ? s.getReversedAt().toString() : null);
        m.put("notes", s.getNotes());
        m.put("createdAt", s.getCreatedAt() != null ? s.getCreatedAt().toString() : null);

        Product p = s.getProduct();
        if (p != null) {
            boolean isFash = Boolean.TRUE.equals(p.getIsFashion());
            m.put("isFashion", isFash);
            m.put("isFashionProduct", isFash);
            m.put("size", p.getSize());
            m.put("color", p.getColor());
            m.put("category", p.getCategory());
        }
        return m;
    }

    private Long getLong(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.longValue();
        return null;
    }
    private int getInt(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.intValue();
        return 0;
    }
}
