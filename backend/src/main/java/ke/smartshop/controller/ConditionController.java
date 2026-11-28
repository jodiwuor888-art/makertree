package ke.smartshop.controller;

import ke.smartshop.entity.ConditionLog;
import ke.smartshop.entity.Product;
import ke.smartshop.entity.StockMovement;
import ke.smartshop.entity.User;
import ke.smartshop.repository.ConditionLogRepository;
import ke.smartshop.repository.ProductRepository;
import ke.smartshop.repository.StockMovementRepository;
import ke.smartshop.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/condition")
public class ConditionController {

    private final ProductRepository productRepository;
    private final ConditionLogRepository conditionLogRepository;
    private final StockMovementRepository movementRepository;
    private final UserRepository userRepository;

    public ConditionController(ProductRepository productRepository,
                               ConditionLogRepository conditionLogRepository,
                               StockMovementRepository movementRepository,
                               UserRepository userRepository) {
        this.productRepository = productRepository;
        this.conditionLogRepository = conditionLogRepository;
        this.movementRepository = movementRepository;
        this.userRepository = userRepository;
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getLogs(@RequestParam(required = false) Long productId) {
        List<ConditionLog> logs = (productId != null)
                ? conditionLogRepository.findByProductIdOrderByCreatedAtDesc(productId)
                : conditionLogRepository.findAll();

        return ResponseEntity.ok(logs.stream().map(this::toMap).collect(Collectors.toList()));
    }

    @PostMapping("/write-off")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> recordWriteOff(@RequestBody Map<String, Object> body, Authentication auth) {
        Long productId = ((Number) body.get("productId")).longValue();
        String conditionType = (String) body.get("conditionType"); // 'DAMAGED' or 'EXPIRED'
        int qty = ((Number) body.get("quantity")).intValue();
        String reason = (String) body.get("reason");

        if (qty <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Quantity must be greater than zero"));
        }

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new RuntimeException("Product not found"));

        if (product.getRemainingQuantity() < qty) {
            return ResponseEntity.badRequest().body(Map.of("error", "Write-off quantity exceeds remaining stock"));
        }

        User user = auth != null ? userRepository.findByUsername(auth.getName()).orElse(null) : null;
        int prevQty = product.getRemainingQuantity();
        int newQty = prevQty - qty;
        product.setRemainingQuantity(newQty);
        productRepository.save(product);

        ConditionLog.ConditionType type = "EXPIRED".equalsIgnoreCase(conditionType)
                ? ConditionLog.ConditionType.EXPIRED
                : ConditionLog.ConditionType.DAMAGED;

        ConditionLog log = ConditionLog.builder()
                .product(product)
                .conditionType(type)
                .quantity(qty)
                .previousQty(prevQty)
                .newQty(newQty)
                .reason(reason)
                .performedBy(user)
                .build();
        conditionLogRepository.save(log);

        StockMovement.MovementType movType = type == ConditionLog.ConditionType.EXPIRED
                ? StockMovement.MovementType.EXPIRED
                : StockMovement.MovementType.DAMAGED;

        movementRepository.save(StockMovement.builder()
                .product(product)
                .movementType(movType)
                .quantityChange(-qty)
                .previousQty(prevQty)
                .newQty(newQty)
                .referenceId(log.getId())
                .reason("Condition write-off (" + type + "): " + (reason != null ? reason : ""))
                .performedBy(user)
                .build());

        return ResponseEntity.ok(toMap(log));
    }

    private Map<String, Object> toMap(ConditionLog l) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", l.getId());
        m.put("productId", l.getProduct().getId());
        m.put("productName", l.getProduct().getName());
        m.put("conditionType", l.getConditionType().name());
        m.put("quantity", l.getQuantity());
        m.put("previousQty", l.getPreviousQty());
        m.put("newQty", l.getNewQty());
        m.put("reason", l.getReason());
        m.put("performedBy", l.getPerformedBy() != null ? l.getPerformedBy().getFullName() : "Admin");
        m.put("createdAt", l.getCreatedAt() != null ? l.getCreatedAt().toString() : null);
        return m;
    }
}
