package ke.smartshop.controller;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import ke.smartshop.service.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/products")
public class ProductController {

    private final ProductRepository productRepository;
    private final ProductUnitRepository productUnitRepository;
    private final StockMovementRepository movementRepository;
    private final ConditionLogRepository conditionLogRepository;
    private final ReplenishmentRepository replenishmentRepository;
    private final StockAdjustmentRepository stockAdjustmentRepository;
    private final SaleRepository saleRepository;
    private final DebtRepository debtRepository;
    private final UserRepository userRepository;
    private final ImageStorageService imageStorageService;
    private final ke.smartshop.repository.AuditLogRepository auditLogRepository;
    private final ProductLanguageNormalizerService languageNormalizer;
    private final ke.smartshop.service.TenantResolverService tenantResolver;

    public ProductController(ProductRepository productRepository,
                             ProductUnitRepository productUnitRepository,
                             StockMovementRepository movementRepository,
                             ConditionLogRepository conditionLogRepository,
                             ReplenishmentRepository replenishmentRepository,
                             StockAdjustmentRepository stockAdjustmentRepository,
                             SaleRepository saleRepository,
                             DebtRepository debtRepository,
                             UserRepository userRepository,
                             ImageStorageService imageStorageService,
                             ke.smartshop.repository.AuditLogRepository auditLogRepository,
                             ProductLanguageNormalizerService languageNormalizer,
                             ke.smartshop.service.TenantResolverService tenantResolver) {
        this.productRepository = productRepository;
        this.productUnitRepository = productUnitRepository;
        this.movementRepository = movementRepository;
        this.conditionLogRepository = conditionLogRepository;
        this.replenishmentRepository = replenishmentRepository;
        this.stockAdjustmentRepository = stockAdjustmentRepository;
        this.saleRepository = saleRepository;
        this.debtRepository = debtRepository;
        this.userRepository = userRepository;
        this.imageStorageService = imageStorageService;
        this.auditLogRepository = auditLogRepository;
        this.languageNormalizer = languageNormalizer;
        this.tenantResolver = tenantResolver;
    }

    // ---- GET all products ----
    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> getAllProducts(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            Authentication auth) {

        List<Product> products;
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);

        if (search != null && !search.isBlank()) {
            String trimmed = search.trim();
            Set<String> searchKeywords = languageNormalizer != null
                    ? languageNormalizer.getSearchKeywords(trimmed)
                    : Set.of(trimmed.toLowerCase());

            List<Product> all = (callerTenantId != null && !tenantResolver.isSuperAdmin(auth))
                    ? productRepository.findByTenantId(callerTenantId)
                    : productRepository.findAll();

            products = all.stream().filter(p -> {
                String n = p.getName() != null ? p.getName().toLowerCase() : "";
                String c = p.getCategory() != null ? p.getCategory().toLowerCase() : "";
                String s = p.getSubcategory() != null ? p.getSubcategory().toLowerCase() : "";
                String b = p.getBrand() != null ? p.getBrand().toLowerCase() : "";
                String d = p.getDescription() != null ? p.getDescription().toLowerCase() : "";
                String pkg = p.getPackagingType() != null ? p.getPackagingType().toLowerCase() : "";
                String fullText = String.join(" ", n, c, s, b, d, pkg);

                // Direct match
                if (fullText.contains(trimmed.toLowerCase())) return true;

                // Synonym & translated keyword matches (Swahili <-> English)
                for (String kw : searchKeywords) {
                    if (kw.length() >= 2 && fullText.contains(kw)) {
                        return true;
                    }
                }
                return false;
            }).collect(Collectors.toList());

        } else if (category != null && !category.isBlank()) {
            List<Product> catProducts = productRepository.findByCategoryIgnoreCase(category.trim());
            if (callerTenantId != null && !tenantResolver.isSuperAdmin(auth)) {
                products = catProducts.stream().filter(p -> p.getTenant() == null || p.getTenant().getId().equals(callerTenantId)).collect(Collectors.toList());
            } else {
                products = catProducts;
            }
        } else {
            if (callerTenantId != null && !tenantResolver.isSuperAdmin(auth)) {
                products = productRepository.findByTenantId(callerTenantId);
            } else {
                products = productRepository.findAll();
            }
        }

        return ResponseEntity.ok(products.stream()
                .map(this::toResponseMap)
                .collect(Collectors.toList()));
    }

    // ---- GET single product ----
    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getProduct(@PathVariable Long id, Authentication auth) {
        return productRepository.findById(id)
                .filter(p -> p.getTenant() == null || tenantResolver.canAccessTenant(auth, p.getTenant().getId()))
                .map(p -> ResponseEntity.ok(toResponseMap(p)))
                .orElse(ResponseEntity.notFound().build());
    }

    // ---- GET low-stock products ----
    @GetMapping("/low-stock")
    public ResponseEntity<List<Map<String, Object>>> getLowStock(Authentication auth) {
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);
        List<Product> list = (callerTenantId != null && !tenantResolver.isSuperAdmin(auth))
                ? productRepository.findLowStockProductsByTenant(callerTenantId)
                : productRepository.findLowStockProducts();
        return ResponseEntity.ok(list.stream()
                .map(this::toResponseMap)
                .collect(Collectors.toList()));
    }

    // ---- GET sold-out products ----
    @GetMapping("/sold-out")
    public ResponseEntity<List<Map<String, Object>>> getSoldOut(Authentication auth) {
        Long callerTenantId = tenantResolver.getCallerTenant(auth).map(tenant -> tenant.getId()).orElse(null);
        List<Product> list = (callerTenantId != null && !tenantResolver.isSuperAdmin(auth))
                ? productRepository.findByTenantIdAndRemainingQuantity(callerTenantId, 0)
                : productRepository.findByRemainingQuantity(0);
        return ResponseEntity.ok(list.stream()
                .map(this::toResponseMap)
                .collect(Collectors.toList()));
    }

    // ---- POST create product (Admin or Junior Admin with permission) ----
    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') or hasAuthority('PERM_REGISTER_PRODUCTS')")
    public ResponseEntity<?> createProduct(
            @RequestBody Map<String, Object> body,
            Authentication auth) {

        String name = getString(body, "name");
        if (name == null || name.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Product name is required"));
        }

        BigDecimal unitPrice = getBigDecimal(body, "unitPrice");
        if (unitPrice.compareTo(BigDecimal.ZERO) < 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Unit price cannot be negative"));
        }

        int initialQuantity = getInt(body, "initialQuantity");
        if (initialQuantity < 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Initial quantity cannot be negative"));
        }

        int minStockThreshold = getIntOrDefault(body, "minStockThreshold", 5);
        if (minStockThreshold < 0) {
            minStockThreshold = 0;
        }

        User creator = userRepository.findByUsername(auth.getName()).orElse(null);

        Product product = new Product();
        product.setName(name);
        product.setCategory(getString(body, "category"));
        product.setSubcategory(getString(body, "subcategory"));
        product.setBrand(getString(body, "brand"));
        product.setPackagingType(getString(body, "packagingType"));
        product.setDescription(getString(body, "description"));
        product.setUnitPrice(unitPrice);
        BigDecimal buyingPrice = getBigDecimal(body, "buyingPrice");
        product.setBuyingPrice(buyingPrice);
        product.setSize(getString(body, "size"));
        product.setColor(getString(body, "color"));
        product.setSupplier(getString(body, "supplier"));
        Boolean isFashion = body.get("isFashion") instanceof Boolean b ? b : 
                           (body.get("isFashionProduct") instanceof Boolean b2 ? b2 : false);
        product.setIsFashion(isFashion);
        product.setIsFashionProduct(isFashion);
        product.setInitialQuantity(initialQuantity);
        product.setRemainingQuantity(initialQuantity);
        product.setMinStockThreshold(minStockThreshold);
        String baseUnit = getString(body, "baseUnit");
        product.setBaseUnit(baseUnit != null && !baseUnit.isBlank() ? baseUnit : "Piece");
        product.setSellingMethod(getString(body, "sellingMethod"));
        product.setCreatedBy(creator);
        product.setTenant(tenantResolver.getCallerTenant(auth).orElse(null));

        // Expiry date
        String expiryStr = getString(body, "expiryDate");
        if (expiryStr != null && !expiryStr.isBlank()) {
            product.setExpiryDate(LocalDate.parse(expiryStr));
        }

        // Image & Pinterest fields
        String imageSource = getString(body, "imageSource");
        String imageSourceUrl = getString(body, "imageSourceUrl");
        String imageType = getString(body, "imageType");
        String pinUrl = getString(body, "pinterestPinUrl");
        if (pinUrl == null) pinUrl = imageSourceUrl;

        product.setImageSource(imageSource != null ? imageSource : "NONE");
        product.setImageSourceUrl(imageSourceUrl);
        product.setImageType(imageType != null ? imageType : imageSource);
        product.setPinterestPinUrl(pinUrl);
        product.setCreatorAttribution(getString(body, "creatorAttribution"));
        product.setImageLicense(getString(body, "imageLicense"));

        boolean approved = Boolean.TRUE.equals(body.get("imageApproved"));
        product.setImageApproved(approved);
        product.setImageApprovalStatus(approved ? "APPROVED" : "PENDING");
        product.setProductApprovalStatus("APPROVED");
        product.setSelectedBy(creator);
        product.setApprovedBy(creator);

        product.setAiSuggestedCategory(getString(body, "aiSuggestedCategory"));
        product.setAiSuggestedDescription(getString(body, "aiSuggestedDescription"));
        product.setAiAnalyzed(body.containsKey("aiSuggestedCategory") && body.get("aiSuggestedCategory") != null);

        // Handle base64 image or external URL image
        String imageBase64 = getString(body, "imageBase64");
        String imageUrl = getString(body, "imageUrl");

        if (imageBase64 != null && !imageBase64.isBlank()) {
            try {
                String savedPath = imageStorageService.saveBase64Image(imageBase64, product.getName());
                product.setImageFilePath(savedPath);
                String fileName = java.nio.file.Paths.get(savedPath).getFileName().toString();
                product.setImageUrl("/images/" + fileName);
            } catch (Exception e) {
                // Non-fatal: log and continue without image
            }
        } else if (imageUrl != null && !imageUrl.isBlank()) {
            // If it's a remote URL, cache it locally or retain URL
            try {
                if (imageUrl.startsWith("http://") || imageUrl.startsWith("https://")) {
                    String cachedPath = imageStorageService.downloadAndSaveImage(imageUrl, product.getName());
                    if (cachedPath != null) {
                        product.setImageFilePath(cachedPath);
                        String fileName = java.nio.file.Paths.get(cachedPath).getFileName().toString();
                        product.setImageUrl("/images/" + fileName);
                        if (product.getImageSourceUrl() == null) {
                            product.setImageSourceUrl(imageUrl);
                        }
                    } else {
                        product.setImageUrl(imageUrl);
                    }
                } else {
                    product.setImageUrl(imageUrl);
                }
            } catch (Exception e) {
                product.setImageUrl(imageUrl);
            }
        }

        Product saved = productRepository.save(product);

        // Save multiple selling units & pack pricing
        saveSellingUnits(saved, body.get("sellingUnits"));

        // Record INITIAL_REGISTRATION in audit ledger
        StockMovement movement = StockMovement.builder()
                .product(saved)
                .movementType(StockMovement.MovementType.INITIAL_REGISTRATION)
                .quantityChange(saved.getInitialQuantity())
                .previousQty(0)
                .newQty(saved.getInitialQuantity())
                .reason("Initial product registration")
                .performedBy(creator)
                .build();
        movementRepository.save(movement);

        // Record in permanent AuditLog table
        auditLogRepository.save(new ke.smartshop.entity.AuditLog(
                "PRODUCT_REGISTRATION",
                saved.getId(),
                saved.getName(),
                saved.getImageSource(),
                saved.getImageUrl(),
                creator,
                "Product '" + saved.getName() + "' registered. Image Source: " + saved.getImageSource() + 
                ", Pin: " + (saved.getPinterestPinUrl() != null ? saved.getPinterestPinUrl() : "N/A") +
                ", Approval Status: " + saved.getImageApprovalStatus()
        ));

        return ResponseEntity.ok(toResponseMap(saved));
    }

    // ---- POST approve product & image (Admin only) ----
    @PostMapping("/{id}/approve-image")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> approveImage(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            Authentication auth) {
        Product p = productRepository.findById(id).orElse(null);
        if (p == null) return ResponseEntity.notFound().build();

        if (p.getTenant() != null && !tenantResolver.canAccessTenant(auth, p.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        User admin = userRepository.findByUsername(auth.getName()).orElse(null);
        boolean approved = Boolean.TRUE.equals(body.get("approved"));
        String license = getString(body, "license");
        String attribution = getString(body, "attribution");

        p.setImageApproved(approved);
        p.setImageApprovalStatus(approved ? "APPROVED" : "REJECTED");
        p.setProductApprovalStatus(approved ? "APPROVED" : "PENDING");
        if (license != null) p.setImageLicense(license);
        if (attribution != null) p.setCreatorAttribution(attribution);
        p.setApprovedBy(admin);

        Product saved = productRepository.save(p);

        auditLogRepository.save(new ke.smartshop.entity.AuditLog(
                approved ? "IMAGE_APPROVAL" : "IMAGE_REJECTION",
                saved.getId(),
                saved.getName(),
                saved.getImageSource(),
                saved.getImageUrl(),
                admin,
                "Product image approval status set to " + (approved ? "APPROVED" : "REJECTED") + " by Administrator " + (admin != null ? admin.getUsername() : "ADMIN")
        ));

        return ResponseEntity.ok(toResponseMap(saved));
    }

    // ---- PUT update product (Admin only) ----
    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<?> updateProduct(
            @PathVariable Long id,
            @RequestBody Map<String, Object> body,
            Authentication auth) {
        Product p = productRepository.findById(id).orElse(null);
        if (p == null) return ResponseEntity.notFound().build();

        if (p.getTenant() != null && !tenantResolver.canAccessTenant(auth, p.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }

        if (body.containsKey("name") && body.get("name") != null) {
            String name = getString(body, "name");
            if (name != null && !name.isBlank()) p.setName(name);
        }
        if (body.containsKey("category") && body.get("category") != null) p.setCategory(getString(body, "category"));
        if (body.containsKey("subcategory")) p.setSubcategory(getString(body, "subcategory"));
        if (body.containsKey("brand")) p.setBrand(getString(body, "brand"));
        if (body.containsKey("packagingType")) p.setPackagingType(getString(body, "packagingType"));
        if (body.containsKey("description")) p.setDescription(getString(body, "description"));
        if (body.containsKey("unitPrice") && body.get("unitPrice") != null) {
            BigDecimal price = getBigDecimal(body, "unitPrice");
            if (price.compareTo(BigDecimal.ZERO) >= 0) p.setUnitPrice(price);
        }
        if (body.containsKey("buyingPrice")) {
            p.setBuyingPrice(getBigDecimal(body, "buyingPrice"));
        }
        if (body.containsKey("size")) p.setSize(getString(body, "size"));
        if (body.containsKey("color")) p.setColor(getString(body, "color"));
        if (body.containsKey("supplier")) p.setSupplier(getString(body, "supplier"));
        if (body.containsKey("sellingMethod")) p.setSellingMethod(getString(body, "sellingMethod"));
        if (body.containsKey("isFashion")) {
            Boolean fashVal = body.get("isFashion") instanceof Boolean b ? b : Boolean.parseBoolean(String.valueOf(body.get("isFashion")));
            p.setIsFashion(fashVal);
            p.setIsFashionProduct(fashVal);
        } else if (body.containsKey("isFashionProduct")) {
            Boolean fashVal = body.get("isFashionProduct") instanceof Boolean b ? b : Boolean.parseBoolean(String.valueOf(body.get("isFashionProduct")));
            p.setIsFashion(fashVal);
            p.setIsFashionProduct(fashVal);
        }
        if (body.containsKey("remainingQuantity") && body.get("remainingQuantity") != null) {
            int qty = getInt(body, "remainingQuantity");
            if (qty >= 0) p.setRemainingQuantity(qty);
        } else if (body.containsKey("quantityToAdd") && body.get("quantityToAdd") != null) {
            int qtyToAdd = getInt(body, "quantityToAdd");
            if (qtyToAdd > 0) {
                int prev = p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0;
                int updated = prev + qtyToAdd;
                p.setRemainingQuantity(updated);

                User actor = auth != null ? userRepository.findByUsername(auth.getName()).orElse(null) : null;
                StockMovement movement = StockMovement.builder()
                        .product(p)
                        .movementType(StockMovement.MovementType.REPLENISHMENT)
                        .quantityChange(qtyToAdd)
                        .previousQty(prev)
                        .newQty(updated)
                        .reason(getString(body, "restockReason") != null ? getString(body, "restockReason") : "Stock addition via product update")
                        .performedBy(actor)
                        .build();
                if (p.getTenant() != null) movement.setTenant(p.getTenant());
                movementRepository.save(movement);
            }
        }
        if (body.containsKey("minStockThreshold") && body.get("minStockThreshold") != null) {
            int thresh = getInt(body, "minStockThreshold");
            if (thresh >= 0) p.setMinStockThreshold(thresh);
        }
        if (body.containsKey("imageUrl")) p.setImageUrl(getString(body, "imageUrl"));
        if (body.containsKey("baseUnit") && body.get("baseUnit") != null) {
            String bu = getString(body, "baseUnit");
            if (bu != null && !bu.isBlank()) p.setBaseUnit(bu);
        }

        Product saved = productRepository.save(p);
        if (body.containsKey("sellingUnits")) {
            saveSellingUnits(saved, body.get("sellingUnits"));
        }
        return ResponseEntity.ok(toResponseMap(saved));
    }

    // ---- DELETE product (Admin only) ----
    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> deleteProduct(@PathVariable Long id, Authentication auth) {
        Optional<Product> optionalProduct = productRepository.findById(id);
        if (optionalProduct.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        Product product = optionalProduct.get();
        if (product.getTenant() != null && !tenantResolver.canAccessTenant(auth, product.getTenant().getId())) {
            return ResponseEntity.status(403).body(Map.of("error", "Access denied: product belongs to another store"));
        }
        String productName = product.getName();
        int remainingQty = product.getRemainingQuantity() != null ? product.getRemainingQuantity() : 0;
        BigDecimal stockValuation = product.getTotalRemainingValue();

        User admin = null;
        if (auth != null && auth.getName() != null) {
            admin = userRepository.findByUsername(auth.getName()).orElse(null);
        }

        // 1. Cleanly remove/dissociate dependent child records to satisfy foreign key integrity
        productUnitRepository.deleteByProductId(id);
        movementRepository.deleteByProductId(id);
        stockAdjustmentRepository.deleteByProductId(id);
        conditionLogRepository.deleteByProductId(id);
        replenishmentRepository.deleteByProductId(id);
        debtRepository.detachProductFromDebts(id);
        saleRepository.deleteByProductId(id);

        // 2. Delete the parent product record
        productRepository.delete(product);

        // 3. Log the product deletion audit entry
        try {
            auditLogRepository.save(new ke.smartshop.entity.AuditLog(
                    "PRODUCT_DELETION",
                    id,
                    productName,
                    product.getImageSource(),
                    product.getImageUrl(),
                    admin,
                    "Product '" + productName + "' deleted by Administrator. Removed " +
                    remainingQty + " remaining stock units (valued at KSh " + stockValuation + ")."
            ));
        } catch (Exception ignored) {}

        return ResponseEntity.noContent().build();
    }

    // ---- Helper: convert Product to response map ----
    private Map<String, Object> toResponseMap(Product p) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", p.getId());
        m.put("name", p.getName());
        m.put("category", p.getCategory());
        m.put("subcategory", p.getSubcategory());
        m.put("brand", p.getBrand());
        m.put("packagingType", p.getPackagingType());
        m.put("description", p.getDescription());
        m.put("buyingPrice", p.getBuyingPrice());
        m.put("unitPrice", p.getUnitPrice());
        m.put("baseUnit", p.getBaseUnit());

        List<ProductUnit> units = productUnitRepository.findByProductId(p.getId());
        if (units == null || units.isEmpty()) {
            units = new ArrayList<>();
            units.add(new ProductUnit(p, p.getBaseUnit(), 1.0, p.getUnitPrice(), true));
        }
        List<Map<String, Object>> unitsList = units.stream().map(u -> {
            Map<String, Object> um = new LinkedHashMap<>();
            um.put("id", u.getId());
            um.put("unitName", u.getUnitName());
            um.put("conversionFactor", u.getConversionFactor());
            um.put("sellingPrice", u.getSellingPrice());
            um.put("barcode", u.getBarcode());
            um.put("isBaseUnit", u.getIsBaseUnit());
            um.put("isActive", u.getIsActive());
            return um;
        }).collect(Collectors.toList());
        m.put("sellingUnits", unitsList);
        m.put("sellingMethod", p.getSellingMethod());

        m.put("size", p.getSize());
        m.put("color", p.getColor());
        m.put("supplier", p.getSupplier());
        m.put("isFashion", p.getIsFashion());
        m.put("isFashionProduct", p.getIsFashion());
        m.put("initialQuantity", p.getInitialQuantity());
        m.put("remainingQuantity", p.getRemainingQuantity());
        m.put("minStockThreshold", p.getMinStockThreshold());
        m.put("expiryDate", p.getExpiryDate() != null ? p.getExpiryDate().toString() : null);
        m.put("totalRemainingValue", p.getTotalRemainingValue());
        m.put("stockStatus", p.getStockStatus());
        m.put("imageUrl", p.getImageUrl());
        m.put("imageSource", p.getImageSource());
        m.put("imageSourceUrl", p.getImageSourceUrl());
        m.put("pinterestPinUrl", p.getPinterestPinUrl());
        m.put("creatorAttribution", p.getCreatorAttribution());
        m.put("imageLicense", p.getImageLicense());
        m.put("imageApprovalStatus", p.getImageApprovalStatus());
        m.put("productApprovalStatus", p.getProductApprovalStatus());
        String selectedByName = null;
        try {
            selectedByName = p.getSelectedBy() != null ? p.getSelectedBy().getUsername() : null;
        } catch (Exception ignored) {}

        String approvedByName = null;
        try {
            approvedByName = p.getApprovedBy() != null ? p.getApprovedBy().getUsername() : null;
        } catch (Exception ignored) {}

        m.put("selectedBy", selectedByName);
        m.put("approvedBy", approvedByName);
        m.put("imageType", p.getImageType());
        m.put("imageApproved", p.getImageApproved());
        m.put("aiAnalyzed", p.getAiAnalyzed());
        m.put("tenantId", p.getTenant() != null ? p.getTenant().getId() : null);
        m.put("shopName", p.getTenant() != null ? p.getTenant().getName() : "—");
        m.put("createdAt", p.getCreatedAt() != null ? p.getCreatedAt().toString() : null);
        m.put("updatedAt", p.getUpdatedAt() != null ? p.getUpdatedAt().toString() : null);
        return m;
    }

    private String getString(Map<String, Object> m, String key) {
        Object v = m.get(key);
        return v instanceof String s ? (s.isBlank() ? null : s.trim()) : null;
    }
    private BigDecimal getBigDecimal(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return BigDecimal.valueOf(n.doubleValue());
        if (v instanceof String s) return new BigDecimal(s);
        return BigDecimal.ZERO;
    }
    private int getInt(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.intValue();
        return 0;
    }
    private int getIntOrDefault(Map<String, Object> m, String key, int def) {
        Object v = m.get(key);
        if (v instanceof Number n) return n.intValue();
        return def;
    }

    private void saveSellingUnits(Product product, Object rawUnits) {
        if (rawUnits instanceof List<?> list && !list.isEmpty()) {
            productUnitRepository.deleteByProductId(product.getId());
            boolean hasBaseUnit = false;
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    String unitName = (String) map.get("unitName");
                    if (unitName == null || unitName.isBlank()) continue;

                    Double factor = 1.0;
                    if (map.get("conversionFactor") instanceof Number n) {
                        factor = n.doubleValue();
                    } else if (map.get("conversionFactor") instanceof String s) {
                        try { factor = Double.parseDouble(s); } catch (Exception ignored) {}
                    }
                    if (factor <= 0) {
                        throw new IllegalArgumentException("Conversion factor must be greater than zero for " + unitName);
                    }

                    BigDecimal price = null;
                    if (map.get("sellingPrice") instanceof Number n) {
                        price = BigDecimal.valueOf(n.doubleValue());
                    } else if (map.get("sellingPrice") instanceof String s) {
                        try { price = new BigDecimal(s); } catch (Exception ignored) {}
                    }
                    if (price == null || price.compareTo(BigDecimal.ZERO) <= 0) {
                        throw new IllegalArgumentException("Selling price must be greater than zero for " + unitName);
                    }

                    Boolean isBase = Boolean.TRUE.equals(map.get("isBaseUnit")) || (factor == 1.0 && !hasBaseUnit);
                    if (isBase) hasBaseUnit = true;

                    ProductUnit unit = new ProductUnit(product, unitName.trim(), factor, price, isBase);
                    if (map.containsKey("isActive")) {
                        unit.setIsActive(!Boolean.FALSE.equals(map.get("isActive")));
                    }
                    if (map.get("barcode") instanceof String bc && !bc.isBlank()) {
                        unit.setBarcode(bc.trim());
                    }
                    productUnitRepository.save(unit);
                }
            }
        } else {
            List<ProductUnit> existing = productUnitRepository.findByProductId(product.getId());
            if (existing.isEmpty()) {
                ProductUnit defaultUnit = new ProductUnit(
                        product,
                        product.getBaseUnit(),
                        1.0,
                        product.getUnitPrice(),
                        true
                );
                productUnitRepository.save(defaultUnit);
            }
        }
    }
}
