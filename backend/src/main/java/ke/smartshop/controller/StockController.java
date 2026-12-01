package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/stock")
public class StockController {

    private final ProductRepository productRepository;
    private final ReplenishmentRepository replenishmentRepository;
    private final StockMovementRepository movementRepository;
    private final UserRepository userRepository;
    private final ke.smartshop.service.TenantResolverService tenantResolver;

    public StockController(ProductRepository productRepository,
                           ReplenishmentRepository replenishmentRepository,
                           StockMovementRepository movementRepository,
                           UserRepository userRepository,
                           ke.smartshop.service.TenantResolverService tenantResolver) {
        this.productRepository = productRepository;
        this.replenishmentRepository = replenishmentRepository;
        this.movementRepository = movementRepository;
        this.userRepository = userRepository;
        this.tenantResolver = tenantResolver;
    }

    // ---- POST replenish stock (Admin or Junior Admin with permission) ----
    @PostMapping("/{productId}/replenish")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') or hasAuthority('PERM_ADD_STOCK')")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> replenish(
            @PathVariable Long productId,
            @RequestBody Map<String, Object> body,
            Authentication auth) {

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new RuntimeException("Product not found"));

        if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        int qtyAdded = getInt(body, "quantityAdded");
        if (qtyAdded <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Quantity added must be greater than zero"));
        }

        String notes = (String) body.get("notes");
        User performer = userRepository.findByUsername(auth.getName()).orElse(null);

        int previousQty = product.getRemainingQuantity();
        int newQty = previousQty + qtyAdded;
        product.setRemainingQuantity(newQty);
        productRepository.save(product);

        Replenishment replenishment = Replenishment.builder()
                .product(product)
                .quantityAdded(qtyAdded)
                .previousQty(previousQty)
                .newQty(newQty)
                .performedBy(performer)
                .notes(notes)
                .build();
        replenishmentRepository.save(replenishment);

        // Record REPLENISHMENT movement
        StockMovement m = StockMovement.builder()
                .product(product)
                .movementType(StockMovement.MovementType.REPLENISHMENT)
                .quantityChange(qtyAdded)
                .previousQty(previousQty)
                .newQty(newQty)
                .referenceId(replenishment.getId())
                .reason(notes != null ? notes : "Stock replenishment")
                .performedBy(performer)
                .build();
        m.setTenant(product.getTenant());
        movementRepository.save(m);

        return ResponseEntity.ok(Map.of(
            "productId", product.getId(),
            "productName", product.getName(),
            "quantityAdded", qtyAdded,
            "previousQty", previousQty,
            "newQty", newQty
        ));
    }

    // ---- POST adjust stock (Admin only) ----
    @PostMapping("/{productId}/adjust")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') or hasAuthority('PERM_ADJUST_STOCK')")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> adjust(
            @PathVariable Long productId,
            @RequestBody Map<String, Object> body,
            Authentication auth) {

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new RuntimeException("Product not found"));

        if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        String adjustmentType = (String) body.get("adjustmentType");  // 'INCREASE' | 'DECREASE'
        int qtyAdjusted = getInt(body, "quantityAdjusted");
        String reason = (String) body.get("reason");

        if (reason == null || reason.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Reason is mandatory for stock adjustments"));
        }
        if (qtyAdjusted <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Quantity must be greater than zero"));
        }

        User admin = userRepository.findByUsername(auth.getName()).orElse(null);
        int previousQty = product.getRemainingQuantity();
        int newQty;
        int qtyChange;

        if ("DECREASE".equals(adjustmentType)) {
            if (qtyAdjusted > previousQty) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Cannot decrease by more than current stock (" + previousQty + " units)"
                ));
            }
            newQty = previousQty - qtyAdjusted;
            qtyChange = -qtyAdjusted;
        } else {
            newQty = previousQty + qtyAdjusted;
            qtyChange = qtyAdjusted;
        }

        product.setRemainingQuantity(newQty);
        productRepository.save(product);

        // Record ADJUSTMENT movement
        // Record ADJUSTMENT movement
        StockMovement adjMove = StockMovement.builder()
                .product(product)
                .movementType(StockMovement.MovementType.ADJUSTMENT)
                .quantityChange(qtyChange)
                .previousQty(previousQty)
                .newQty(newQty)
                .reason(reason)
                .performedBy(admin)
                .build();
        adjMove.setTenant(product.getTenant());
        movementRepository.save(adjMove);

        return ResponseEntity.ok(Map.of(
            "productId", product.getId(),
            "adjustmentType", adjustmentType,
            "previousQty", previousQty,
            "newQty", newQty
        ));
    }

    // ---- POST customer return (+Stock) ----
    @PostMapping("/{productId}/customer-return")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'CASHIER') or hasAuthority('PERM_PROCESS_RETURNS')")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> customerReturn(
            @PathVariable Long productId,
            @RequestBody Map<String, Object> body,
            Authentication auth) {

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new RuntimeException("Product not found"));

        if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        int qtyReturned = getInt(body, "quantity");
        String reason = (String) body.get("reason");

        if (qtyReturned <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Returned quantity must be greater than zero"));
        }

        User user = auth != null ? userRepository.findByUsername(auth.getName()).orElse(null) : null;
        int previousQty = product.getRemainingQuantity();
        int newQty = previousQty + qtyReturned;
        product.setRemainingQuantity(newQty);
        productRepository.save(product);

        // Record CUSTOMER_RETURN movement
        StockMovement retMove = StockMovement.builder()
                .product(product)
                .movementType(StockMovement.MovementType.CUSTOMER_RETURN)
                .quantityChange(qtyReturned)
                .previousQty(previousQty)
                .newQty(newQty)
                .reason(reason != null && !reason.isBlank() ? "Customer Return: " + reason.trim() : "Customer Return")
                .performedBy(user)
                .build();
        retMove.setTenant(product.getTenant());
        movementRepository.save(retMove);

        return ResponseEntity.ok(Map.of(
            "productId", product.getId(),
            "productName", product.getName(),
            "quantityReturned", qtyReturned,
            "previousQty", previousQty,
            "newQty", newQty
        ));
    }

    // ---- GET stock movements ----
    @GetMapping("/movements")
    public ResponseEntity<List<Map<String, Object>>> getMovements(
            @RequestParam(required = false) Long productId,
            @RequestParam(required = false) String type,
            Authentication auth) {

        List<StockMovement> movements;
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);

        if (productId != null) {
            movements = movementRepository.findByProductIdOrderByCreatedAtDesc(productId);
        } else if (type != null && !type.isBlank()) {
            try {
                StockMovement.MovementType mType = StockMovement.MovementType.valueOf(type.trim().toUpperCase());
                movements = movementRepository.findByMovementTypeOrderByCreatedAtDesc(mType);
            } catch (IllegalArgumentException e) {
                return ResponseEntity.badRequest().build();
            }
        } else {
            if (callerTenantId != null && !tenantResolver.isSuperAdmin(auth)) {
                movements = movementRepository.findByTenantIdOrderByCreatedAtDesc(callerTenantId);
            } else {
                movements = movementRepository.findAllOrderByCreatedAtDesc();
            }
        }

        if (callerTenantId != null && !tenantResolver.isSuperAdmin(auth)) {
            movements = movements.stream()
                    .filter(m -> m.getTenant() == null || m.getTenant().getId().equals(callerTenantId))
                    .collect(Collectors.toList());
        }

        return ResponseEntity.ok(movements.stream()
                .map(this::movementToMap)
                .collect(Collectors.toList()));
    }

    private Map<String, Object> movementToMap(StockMovement m) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", m.getId());
        map.put("productId", m.getProduct().getId());
        map.put("productName", m.getProduct().getName());
        map.put("movementType", m.getMovementType().name());
        map.put("quantityChange", m.getQuantityChange());
        map.put("quantityAffected", m.getQuantityChange());
        map.put("previousQty", m.getPreviousQty());
        map.put("previousQuantity", m.getPreviousQty());
        map.put("newQty", m.getNewQty());
        map.put("newQuantity", m.getNewQty());
        map.put("reason", m.getReason());
        map.put("performedBy", m.getPerformedBy() != null ? m.getPerformedBy().getFullName() : "System");
        map.put("responsibleUser", m.getPerformedBy() != null ? m.getPerformedBy().getFullName() : "System");
        map.put("createdAt", m.getCreatedAt() != null ? m.getCreatedAt().toString() : null);
        if (m.getCreatedAt() != null) {
            map.put("date", m.getCreatedAt().toLocalDate().toString());
            map.put("time", m.getCreatedAt().toLocalTime().toString().substring(0, 5));
        }

        Product p = m.getProduct();
        if (p != null) {
            boolean isFash = Boolean.TRUE.equals(p.getIsFashion()) || Boolean.TRUE.equals(p.getIsFashionProduct());
            map.put("isFashion", isFash);
            map.put("isFashionProduct", isFash);
            map.put("size", p.getSize());
            map.put("color", p.getColor());
            map.put("category", p.getCategory());
        }
        return map;
    }

    private int getInt(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.intValue();
        return 0;
    }
}
