package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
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
    private final ProductUnitRepository productUnitRepository;
    private final StockMovementRepository movementRepository;
    private final UserRepository userRepository;
    private final ke.smartshop.service.TenantResolverService tenantResolver;

    public SaleController(SaleRepository saleRepository,
                          ProductRepository productRepository,
                          ProductUnitRepository productUnitRepository,
                          StockMovementRepository movementRepository,
                          UserRepository userRepository,
                          ke.smartshop.service.TenantResolverService tenantResolver) {
        this.saleRepository = saleRepository;
        this.productRepository = productRepository;
        this.productUnitRepository = productUnitRepository;
        this.movementRepository = movementRepository;
        this.userRepository = userRepository;
        this.tenantResolver = tenantResolver;
    }

    // ---- GET all sales ----
    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getAllSales(Authentication auth) {
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);

        List<Sale> sales;
        if (callerTenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            sales = saleRepository.findByTenantOrGlobalOrderByCreatedAtDesc(callerTenantId);
        } else {
            sales = saleRepository.findAll().stream()
                    .sorted(Comparator.comparing((Sale sale) -> sale.getCreatedAt()).reversed())
                    .collect(Collectors.toList());
        }

        return ResponseEntity.ok(sales.stream()
                .map(this::toMap)
                .collect(Collectors.toList()));
    }

    // ---- GET today's sales total ----
    @GetMapping("/today-total")
    public ResponseEntity<Map<String, Object>> todayTotal(Authentication auth) {
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);
        java.time.LocalDate today = java.time.LocalDate.now();
        BigDecimal total = saleRepository.getSalesTotalBetweenAndTenant(
                today.atStartOfDay(),
                today.atTime(java.time.LocalTime.MAX),
                tenantResolver.isSuperAdmin(auth) ? null : callerTenantId
        );
        return ResponseEntity.ok(Map.of("todayTotal", total != null ? total : BigDecimal.ZERO));
    }

    // ---- POST record a sale (Single item or multi-item cart) ----
    @PostMapping
    @Transactional
    public ResponseEntity<?> recordSale(@RequestBody Map<String, Object> body, Authentication auth) {
        if (body.containsKey("items") && body.get("items") instanceof List<?> list && !list.isEmpty()) {
            return processCartCheckout(body, list, auth);
        }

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

        Object rawNotes = body.get("notes") != null ? body.get("notes") : body.get("customerNote");
        String notes = rawNotes instanceof String s ? s : null;
        if (notes != null && notes.length() > 500) {
            notes = notes.substring(0, 500);
        }

        Product product = productRepository.findByIdForUpdate(productId).orElse(null);
        if (product == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Product not found"));
        }

        if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        SellingOptionInfo opt = resolveSellingOption(product, getLongFromMap(body, "sellingUnitId"), body.get("unitName"), body.get("conversionFactor"), body.get("unitPrice"), auth);
        double conversionFactor = opt.conversionFactor;
        String unitName = opt.unitName;
        BigDecimal sellingPrice = opt.unitPrice;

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

    // ---- POST batch checkout (Cart sale with multi-item transactional execution) ----
    @PostMapping("/checkout")
    @Transactional
    public ResponseEntity<?> checkout(@RequestBody Map<String, Object> body, Authentication auth) {
        List<?> items = (List<?>) body.get("items");
        if (items == null || items.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "At least one item is required in the sale"));
        }
        return processCartCheckout(body, items, auth);
    }

    private ResponseEntity<?> processCartCheckout(Map<String, Object> body, List<?> rawItems, Authentication auth) {
        String rawPayment = (String) body.getOrDefault("paymentMethod", "CASH");
        String paymentMethod = (rawPayment != null && !rawPayment.isBlank()) ? rawPayment.trim().toUpperCase() : "CASH";
        if (paymentMethod.length() > 30) paymentMethod = paymentMethod.substring(0, 30);

        String notes = (String) body.get("notes");
        if (notes != null && notes.length() > 500) notes = notes.substring(0, 500);

        BigDecimal discount = BigDecimal.ZERO;
        if (body.get("discount") instanceof Number n) {
            discount = BigDecimal.valueOf(n.doubleValue());
        } else if (body.get("discount") instanceof String s && !s.isBlank()) {
            try { discount = new BigDecimal(s.trim()); } catch (Exception ignored) {}
        }
        if (discount.compareTo(BigDecimal.ZERO) < 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Discount cannot be negative"));
        }

        // Phase 1: Pre-validation & aggregate total base-unit demand per productId before modifying any records
        Map<Long, Integer> totalBaseUnitsByProduct = new HashMap<>();
        Map<Long, Product> productCache = new HashMap<>();
        for (Object itemObj : rawItems) {
            if (!(itemObj instanceof Map<?, ?> item)) continue;
            Long productId = getLongFromMap(item, "productId");
            if (productId == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "Each cart item must have a valid productId"));
            }

            int qty = getIntFromMap(item, "quantitySold");
            if (qty <= 0) {
                return ResponseEntity.badRequest().body(Map.of("error", "Quantity sold must be greater than zero"));
            }

            Product product = productCache.computeIfAbsent(productId, id -> productRepository.findByIdForUpdate(id).orElse(null));
            if (product == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "Product ID " + productId + " not found"));
            }

            if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
                return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
            }

            SellingOptionInfo opt = resolveSellingOption(product, getLongFromMap(item, "sellingUnitId"), item.get("unitName"), item.get("conversionFactor"), item.get("unitPrice"), auth);
            double factor = opt.conversionFactor;
            int baseUnitsToDeduct = (int) Math.round(qty * factor);
            if (baseUnitsToDeduct <= 0) baseUnitsToDeduct = qty;
            String unitName = opt.unitName;

            int cumulativeNeeded = totalBaseUnitsByProduct.getOrDefault(productId, 0) + baseUnitsToDeduct;
            if (product.getRemainingQuantity() < cumulativeNeeded) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Insufficient stock for " + product.getName() + ": cart requires " + cumulativeNeeded +
                             " " + product.getBaseUnit() + "(s) across items (" + qty + " " + unitName + "), but only " +
                             product.getRemainingQuantity() + " available in stock."
                ));
            }
            totalBaseUnitsByProduct.put(productId, cumulativeNeeded);
        }

        // Phase 2: Atomically deduct inventory, record sales, and log audit movements
        User cashier = auth != null ? userRepository.findByUsername(auth.getName()).orElse(null) : null;
        String baseReceiptNo = generateReceiptNo();
        List<Sale> savedSales = new ArrayList<>();
        BigDecimal cartTotal = BigDecimal.ZERO;
        int totalBaseUnitsDeducted = 0;

        for (int i = 0; i < rawItems.size(); i++) {
            Object itemObj = rawItems.get(i);
            if (!(itemObj instanceof Map<?, ?> item)) continue;

            Long productId = getLongFromMap(item, "productId");
            int qty = getIntFromMap(item, "quantitySold");
            Product product = productCache.get(productId);

            SellingOptionInfo opt = resolveSellingOption(product, getLongFromMap(item, "sellingUnitId"), item.get("unitName"), item.get("conversionFactor"), item.get("unitPrice"), auth);
            double factor = opt.conversionFactor;
            int baseUnitsToDeduct = (int) Math.round(qty * factor);
            if (baseUnitsToDeduct <= 0) baseUnitsToDeduct = qty;
            String unitName = opt.unitName;
            BigDecimal price = opt.unitPrice;
            BigDecimal lineTotal = price.multiply(BigDecimal.valueOf(qty));
            cartTotal = cartTotal.add(lineTotal);
            totalBaseUnitsDeducted += baseUnitsToDeduct;

            Tenant tenant = tenantResolver.getCallerTenant(auth).orElse(product.getTenant());

            // Deduct stock
            int prevQty = product.getRemainingQuantity();
            product.setRemainingQuantity(prevQty - baseUnitsToDeduct);
            productRepository.save(product);

            // Generate unique receipt number for line item (shared receipt prefix)
            String itemReceiptNo = rawItems.size() == 1 ? baseReceiptNo : baseReceiptNo + "-" + (i + 1);

            Sale sale = Sale.builder()
                    .receiptNo(itemReceiptNo)
                    .product(product)
                    .quantitySold(qty)
                    .unitPrice(price)
                    .totalAmount(lineTotal)
                    .unitName(unitName)
                    .conversionFactor(factor)
                    .baseUnitsDeducted(baseUnitsToDeduct)
                    .paymentMethod(paymentMethod)
                    .cashier(cashier)
                    .isReversed(false)
                    .notes(notes)
                    .build();
            sale.setTenant(tenant);
            Sale saved = saleRepository.save(sale);
            savedSales.add(saved);

            // Record movement
            StockMovement movement = StockMovement.builder()
                    .product(product)
                    .movementType(StockMovement.MovementType.SALE)
                    .quantityChange(-baseUnitsToDeduct)
                    .previousQty(prevQty)
                    .newQty(product.getRemainingQuantity())
                    .referenceId(saved.getId())
                    .reason("Sale — Receipt: " + itemReceiptNo + " [" + qty + " " + unitName + " = " + baseUnitsToDeduct + " " + product.getBaseUnit() + "]")
                    .performedBy(cashier)
                    .build();
            movement.setTenant(tenant);
            movementRepository.save(movement);
        }

        BigDecimal finalPayable = cartTotal.subtract(discount);
        if (finalPayable.compareTo(BigDecimal.ZERO) < 0) finalPayable = BigDecimal.ZERO;

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("receiptNo", baseReceiptNo);
        response.put("cartSubtotal", cartTotal);
        response.put("discount", discount);
        response.put("totalAmount", finalPayable);
        response.put("totalPiecesDeducted", totalBaseUnitsDeducted);
        response.put("paymentMethod", paymentMethod);
        response.put("itemCount", savedSales.size());
        response.put("cashier", cashier != null ? cashier.getFullName() : "Cashier");
        response.put("createdAt", java.time.LocalDateTime.now().toString());
        response.put("sales", savedSales.stream().map(this::toMap).collect(Collectors.toList()));

        return ResponseEntity.ok(response);
    }

    // ---- POST reverse a sale (Admin only) ----
    @PostMapping("/{id}/reverse")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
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
            boolean isFash = Boolean.TRUE.equals(p.getIsFashion()) || Boolean.TRUE.equals(p.getIsFashionProduct());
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

    private Long getLongFromMap(Map<?, ?> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.longValue();
        if (v instanceof String s) {
            try { return Long.parseLong(s.trim()); } catch (Exception ignored) {}
        }
        return null;
    }

    private int getIntFromMap(Map<?, ?> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.intValue();
        if (v instanceof String s) {
            try { return Integer.parseInt(s.trim()); } catch (Exception ignored) {}
        }
        return 0;
    }

    private SellingOptionInfo resolveSellingOption(Product product, Long sellingUnitId, Object unitNameObj, Object factorObj, Object priceObj, Authentication auth) {
        String baseUnit = product.getBaseUnit() != null ? product.getBaseUnit() : "Piece";
        BigDecimal basePrice = product.getUnitPrice();
        String reqUnitName = unitNameObj instanceof String s ? s.trim() : null;

        // If product is Standard Unit Price or Clothing & Fashion, enforce authoritative base pricing & 1:1 deduction
        if ("STANDARD".equalsIgnoreCase(product.getSellingMethod()) || Boolean.TRUE.equals(product.getIsFashion())) {
            return new SellingOptionInfo("1 " + baseUnit, 1.0, basePrice);
        }

        // For Multiple Selling Options products, match against active DB-configured selling units first
        List<ProductUnit> units = productUnitRepository.findByProductId(product.getId());
        if (units != null && !units.isEmpty()) {
            if (sellingUnitId != null) {
                for (ProductUnit u : units) {
                    if (!Boolean.FALSE.equals(u.getIsActive()) && sellingUnitId.equals(u.getId())) {
                        return new SellingOptionInfo(u.getUnitName(), u.getConversionFactor(), u.getSellingPrice());
                    }
                }
            }
            if (reqUnitName != null && !reqUnitName.isBlank()) {
                for (ProductUnit u : units) {
                    if (!Boolean.FALSE.equals(u.getIsActive())
                            && (u.getUnitName().equalsIgnoreCase(reqUnitName)
                            || reqUnitName.toLowerCase().contains(u.getUnitName().toLowerCase()))) {
                        return new SellingOptionInfo(u.getUnitName(), u.getConversionFactor(), u.getSellingPrice());
                    }
                }
            }
        }

        double conversionFactor = 1.0;
        if (factorObj instanceof Number n) {
            conversionFactor = n.doubleValue();
        } else if (factorObj instanceof String s && !s.isBlank()) {
            try { conversionFactor = Double.parseDouble(s.trim()); } catch (Exception ignored) {}
        }
        if (conversionFactor <= 0) conversionFactor = 1.0;

        String unitName = (reqUnitName != null && !reqUnitName.isBlank()) ? reqUnitName : ("1 " + baseUnit);

        // Single base-unit sale always uses authoritative product unit price
        if (Math.abs(conversionFactor - 1.0) < 0.0001) {
            return new SellingOptionInfo(unitName, 1.0, basePrice);
        }

        boolean canOverridePackPrice = auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority())
                        || "ROLE_SUPER_ADMIN".equals(a.getAuthority())
                        || "PERM_MANAGE_PRICING".equals(a.getAuthority()));

        BigDecimal sellingPrice = null;
        if (canOverridePackPrice) {
            if (priceObj instanceof Number n) {
                sellingPrice = BigDecimal.valueOf(n.doubleValue());
            } else if (priceObj instanceof String s && !s.isBlank()) {
                try { sellingPrice = new BigDecimal(s.trim()); } catch (Exception ignored) {}
            }
        }

        if (sellingPrice == null || sellingPrice.compareTo(BigDecimal.ZERO) <= 0) {
            sellingPrice = basePrice.multiply(BigDecimal.valueOf(conversionFactor));
        }

        return new SellingOptionInfo(unitName, conversionFactor, sellingPrice);
    }

    private static class SellingOptionInfo {
        final String unitName;
        final double conversionFactor;
        final BigDecimal unitPrice;

        SellingOptionInfo(String unitName, double conversionFactor, BigDecimal unitPrice) {
            this.unitName = unitName;
            this.conversionFactor = conversionFactor;
            this.unitPrice = unitPrice;
        }
    }
}
