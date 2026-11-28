package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.UserRepository;
import ke.smartshop.service.FashionInventoryService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.util.*;

@RestController
@RequestMapping("/api/fashion")
public class FashionController {

    private final FashionInventoryService fashionService;
    private final UserRepository userRepository;

    public FashionController(FashionInventoryService fashionService, UserRepository userRepository) {
        this.fashionService = fashionService;
        this.userRepository = userRepository;
    }

    private User getAuthenticatedUser(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return null;
        return userRepository.findByUsername(auth.getName()).orElse(null);
    }

    // =========================================================================
    // CATEGORIES
    // =========================================================================

    @GetMapping("/categories")
    public ResponseEntity<List<FashionCategory>> getCategories() {
        return ResponseEntity.ok(fashionService.getActiveCategories());
    }

    @PostMapping("/categories")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> createCategory(@RequestBody FashionCategory category) {
        if (category.getName() == null || category.getName().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Category name is required"));
        }
        return ResponseEntity.ok(fashionService.saveCategory(category));
    }

    @DeleteMapping("/categories/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> deactivateCategory(@PathVariable Long id) {
        fashionService.deactivateCategory(id);
        return ResponseEntity.ok(Map.of("message", "Category deactivated"));
    }

    // =========================================================================
    // VARIANTS
    // =========================================================================

    @GetMapping("/products/{productId}/variants")
    public ResponseEntity<List<FashionVariant>> getProductVariants(@PathVariable Long productId) {
        return ResponseEntity.ok(fashionService.getProductVariants(productId));
    }

    @PostMapping("/products/{productId}/variants")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> addVariant(@PathVariable Long productId,
                                        @RequestBody Map<String, Object> body,
                                        Authentication auth) {
        String size = (String) body.get("size");
        String colour = (String) body.get("colour");
        String modelOrStyle = (String) body.get("modelOrStyle");

        if (size == null || size.isBlank()) return ResponseEntity.badRequest().body(Map.of("error", "Size is required"));
        if (colour == null || colour.isBlank()) return ResponseEntity.badRequest().body(Map.of("error", "Colour is required"));

        BigDecimal buyingPrice = body.get("buyingPrice") != null ? new BigDecimal(body.get("buyingPrice").toString()) : BigDecimal.ZERO;
        BigDecimal sellingPrice = body.get("sellingPrice") != null ? new BigDecimal(body.get("sellingPrice").toString()) : null;
        Integer quantity = body.get("quantity") != null ? ((Number) body.get("quantity")).intValue() : 0;
        Integer minStockAlert = body.get("minStockAlert") != null ? ((Number) body.get("minStockAlert")).intValue() : 2;
        String imageUrl = (String) body.get("imageUrl");

        FashionVariant variant = fashionService.addOrUpdateVariant(
                productId, size, colour, modelOrStyle, buyingPrice, sellingPrice, quantity, minStockAlert, imageUrl, getAuthenticatedUser(auth)
        );
        return ResponseEntity.ok(variant);
    }

    // =========================================================================
    // SALE CHECKOUT WITH SIZE & COLOUR
    // =========================================================================

    @PostMapping("/sales")
    public ResponseEntity<?> recordFashionSale(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long productId = ((Number) body.get("productId")).longValue();
            Long variantId = body.get("variantId") != null ? ((Number) body.get("variantId")).longValue() : null;
            int qty = ((Number) body.get("quantitySold")).intValue();
            BigDecimal customUnitPrice = body.get("unitPrice") != null ? new BigDecimal(body.get("unitPrice").toString()) : null;
            String paymentMethod = (String) body.getOrDefault("paymentMethod", "CASH");
            String notes = (String) body.get("notes");

            Sale sale = fashionService.processFashionSale(productId, variantId, qty, customUnitPrice, paymentMethod, notes, getAuthenticatedUser(auth));
            return ResponseEntity.ok(sale);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // =========================================================================
    // RETURNS & EXCHANGES
    // =========================================================================

    @PostMapping("/exchanges")
    public ResponseEntity<?> recordExchange(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long originalSaleId = body.get("originalSaleId") != null ? ((Number) body.get("originalSaleId")).longValue() : null;
            Long returnedVariantId = ((Number) body.get("returnedVariantId")).longValue();
            int returnedQty = ((Number) body.get("returnedQuantity")).intValue();

            Long replacementVariantId = body.get("replacementVariantId") != null ? ((Number) body.get("replacementVariantId")).longValue() : null;
            int replacementQty = body.get("replacementQuantity") != null ? ((Number) body.get("replacementQuantity")).intValue() : 0;

            String reason = (String) body.get("reason");
            String paymentMethod = (String) body.getOrDefault("paymentMethod", "CASH");

            FashionExchange exchange = fashionService.processExchange(
                    originalSaleId, returnedVariantId, returnedQty, replacementVariantId, replacementQty, reason, paymentMethod, getAuthenticatedUser(auth)
            );
            return ResponseEntity.ok(exchange);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // =========================================================================
    // SUPPLIERS & PURCHASE ORDERS
    // =========================================================================

    @GetMapping("/suppliers")
    public ResponseEntity<List<FashionSupplier>> getSuppliers() {
        return ResponseEntity.ok(fashionService.getSuppliers());
    }

    @PostMapping("/suppliers")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> saveSupplier(@RequestBody FashionSupplier supplier) {
        return ResponseEntity.ok(fashionService.saveSupplier(supplier));
    }

    @GetMapping("/purchases")
    public ResponseEntity<List<FashionPurchaseOrder>> getPurchaseOrders() {
        return ResponseEntity.ok(fashionService.getPurchaseOrders());
    }

    @PostMapping("/purchases")
    @PreAuthorize("hasRole('ADMIN')")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> createPurchaseOrder(@RequestBody Map<String, Object> body, Authentication auth) {
        try {
            Long supplierId = ((Number) body.get("supplierId")).longValue();
            String invoiceRef = (String) body.get("invoiceReference");
            String notes = (String) body.get("notes");
            List<Map<String, Object>> items = (List<Map<String, Object>>) body.get("items");

            FashionPurchaseOrder po = fashionService.createPurchaseOrder(supplierId, invoiceRef, notes, items, getAuthenticatedUser(auth));
            return ResponseEntity.ok(po);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/purchases/{id}/confirm-receipt")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> confirmReceipt(@PathVariable Long id, Authentication auth) {
        try {
            FashionPurchaseOrder po = fashionService.confirmPurchaseReceipt(id, getAuthenticatedUser(auth));
            return ResponseEntity.ok(po);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    // =========================================================================
    // DASHBOARD & ANALYTICS
    // =========================================================================

    @GetMapping("/dashboard")
    public ResponseEntity<Map<String, Object>> getDashboard() {
        return ResponseEntity.ok(fashionService.getFashionDashboardStats());
    }
}
