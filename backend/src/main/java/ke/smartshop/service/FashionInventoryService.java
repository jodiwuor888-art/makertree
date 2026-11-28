package ke.smartshop.service;

import ke.smartshop.entity.*;
import ke.smartshop.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

@Service
public class FashionInventoryService {

    private final ProductRepository productRepository;
    private final FashionVariantRepository variantRepository;
    private final FashionCategoryRepository categoryRepository;
    private final FashionSupplierRepository supplierRepository;
    private final FashionPurchaseOrderRepository purchaseOrderRepository;
    private final FashionExchangeRepository exchangeRepository;
    private final StockMovementRepository movementRepository;
    private final SaleRepository saleRepository;

    public FashionInventoryService(ProductRepository productRepository,
                                  FashionVariantRepository variantRepository,
                                  FashionCategoryRepository categoryRepository,
                                  FashionSupplierRepository supplierRepository,
                                  FashionPurchaseOrderRepository purchaseOrderRepository,
                                  FashionExchangeRepository exchangeRepository,
                                  StockMovementRepository movementRepository,
                                  SaleRepository saleRepository) {
        this.productRepository = productRepository;
        this.variantRepository = variantRepository;
        this.categoryRepository = categoryRepository;
        this.supplierRepository = supplierRepository;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.exchangeRepository = exchangeRepository;
        this.movementRepository = movementRepository;
        this.saleRepository = saleRepository;
    }

    // =========================================================================
    // CATEGORIES
    // =========================================================================

    public List<FashionCategory> getActiveCategories() {
        List<FashionCategory> list = categoryRepository.findByIsActiveTrueOrderByNameAsc();
        if (list.isEmpty()) {
            initDefaultFashionCategories();
            list = categoryRepository.findByIsActiveTrueOrderByNameAsc();
        }
        return list;
    }

    private void initDefaultFashionCategories() {
        List<FashionCategory> defaults = List.of(
            new FashionCategory("Men's Clothing", "MEN", "Shirts, trousers, suits, t-shirts, polo shirts", "bi-person"),
            new FashionCategory("Women's Clothing", "WOMEN", "Dresses, skirts, blouses, tops, trousers", "bi-person-heart"),
            new FashionCategory("Children's Clothing", "KIDS", "Babywear, boys & girls clothes, toddler sets", "bi-emoji-smile"),
            new FashionCategory("Shoes & Sneakers", "UNISEX", "Sneakers, running shoes, official shoes, boots", "bi-boot"),
            new FashionCategory("Sandals & Slippers", "UNISEX", "Casual sandals, slides, flip-flops, home slippers", "bi-water"),
            new FashionCategory("School Shoes", "KIDS", "Black leather school shoes, toughies, parade shoes", "bi-mortarboard"),
            new FashionCategory("Sportswear", "UNISEX", "Jerseys, gym shorts, tracksuits, athletic tights", "bi-bicycle"),
            new FashionCategory("Jackets & Coats", "UNISEX", "Winter jackets, trench coats, windbreakers, hoodies", "bi-shield-shaded"),
            new FashionCategory("Handbags & Backpacks", "UNISEX", "Ladies handbags, school backpacks, travel luggage, wallets", "bi-bag"),
            new FashionCategory("Belts & Fashion Accessories", "UNISEX", "Leather belts, caps, socks, scarves, sunglasses", "bi-watch")
        );
        for (FashionCategory c : defaults) {
            if (categoryRepository.findByNameIgnoreCase(c.getName()).isEmpty()) {
                categoryRepository.save(c);
            }
        }
    }

    public FashionCategory saveCategory(FashionCategory category) {
        if (category.getId() == null && category.getCreatedAt() == null) {
            category.setCreatedAt(LocalDateTime.now());
        }
        return categoryRepository.save(category);
    }

    public void deactivateCategory(Long id) {
        categoryRepository.findById(id).ifPresent(c -> {
            c.setIsActive(false);
            categoryRepository.save(c);
        });
    }

    // =========================================================================
    // VARIANTS & FASHION PRODUCTS
    // =========================================================================

    public List<FashionVariant> getProductVariants(Long productId) {
        return variantRepository.findByProductIdAndIsActiveTrue(productId);
    }

    @Transactional
    public FashionVariant addOrUpdateVariant(Long productId,
                                            String size,
                                            String colour,
                                            String modelOrStyle,
                                            BigDecimal buyingPrice,
                                            BigDecimal sellingPrice,
                                            Integer quantity,
                                            Integer minStockAlert,
                                            String imageUrl,
                                            User user) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new IllegalArgumentException("Product not found with ID: " + productId));

        product.setIsFashionProduct(true);
        if (modelOrStyle != null && !modelOrStyle.isBlank()) {
            product.setModelStyle(modelOrStyle.trim());
        }

        String normSize = size != null ? size.trim().toUpperCase() : "STD";
        String normColour = colour != null ? colour.trim() : "Standard";

        Optional<FashionVariant> existingOpt = variantRepository.findByProductIdAndSizeIgnoreCaseAndColourIgnoreCase(productId, normSize, normColour);
        FashionVariant variant;
        int qtyChange;
        int prevQty;

        if (existingOpt.isPresent()) {
            variant = existingOpt.get();
            prevQty = variant.getQuantity();
            int newTotal = quantity != null ? quantity : prevQty;
            qtyChange = newTotal - prevQty;
            variant.setQuantity(newTotal);
            if (buyingPrice != null) variant.setBuyingPrice(buyingPrice);
            if (sellingPrice != null) variant.setSellingPrice(sellingPrice);
            if (modelOrStyle != null) variant.setModelOrStyle(modelOrStyle);
            if (minStockAlert != null) variant.setMinStockAlert(minStockAlert);
            if (imageUrl != null) variant.setImageUrl(imageUrl);
            variant.setUpdatedAt(LocalDateTime.now());
        } else {
            variant = new FashionVariant();
            variant.setProduct(product);
            variant.setSize(normSize);
            variant.setColour(normColour);
            variant.setModelOrStyle(modelOrStyle != null ? modelOrStyle.trim() : "");
            variant.setBuyingPrice(buyingPrice != null ? buyingPrice : BigDecimal.ZERO);
            variant.setSellingPrice(sellingPrice != null ? sellingPrice : product.getUnitPrice());
            int initQty = quantity != null ? quantity : 0;
            variant.setQuantity(initQty);
            variant.setMinStockAlert(minStockAlert != null ? minStockAlert : 2);
            variant.setImageUrl(imageUrl);
            variant.setSku(generateVariantSku(product.getName(), normSize, normColour));
            variant.setIsActive(true);
            prevQty = 0;
            qtyChange = initQty;
        }

        FashionVariant savedVariant = variantRepository.save(variant);

        // Synchronize parent product remaining quantity to equal sum of its active variants
        syncParentProductQuantity(product);

        // Record stock movement if quantity changed
        if (qtyChange != 0) {
            StockMovement movement = new StockMovement();
            movement.setProduct(product);
            movement.setVariant(savedVariant);
            movement.setVariantSize(savedVariant.getSize());
            movement.setVariantColour(savedVariant.getColour());
            movement.setMovementType(prevQty == 0 ? StockMovement.MovementType.INITIAL_REGISTRATION : StockMovement.MovementType.ADJUSTMENT);
            movement.setQuantityChange(qtyChange);
            movement.setPreviousQty(prevQty);
            movement.setNewQty(savedVariant.getQuantity());
            movement.setReason("Fashion variant stock set: Size " + normSize + ", Colour " + normColour);
            movement.setPerformedBy(user);
            movement.setReferenceId(savedVariant.getId());
            movementRepository.save(movement);
        }

        return savedVariant;
    }

    public void syncParentProductQuantity(Product product) {
        List<FashionVariant> variants = variantRepository.findByProductAndIsActiveTrue(product);
        int total = variants.stream().mapToInt(FashionVariant::getQuantity).sum();
        product.setRemainingQuantity(total);
        productRepository.save(product);
    }

    private String generateVariantSku(String productName, String size, String colour) {
        String pPrefix = productName != null && productName.length() >= 3 
                ? productName.substring(0, 3).toUpperCase().replaceAll("[^A-Z]", "X")
                : "FSH";
        String sClean = size.replaceAll("[^A-Za-z0-9]", "");
        String cClean = colour.replaceAll("[^A-Za-z0-9]", "");
        if (cClean.length() > 3) cClean = cClean.substring(0, 3).toUpperCase();
        return pPrefix + "-" + cClean + "-" + sClean + "-" + System.currentTimeMillis() % 10000;
    }

    // =========================================================================
    // SALES & CHECKOUT FOR FASHION ITEMS
    // =========================================================================

    @Transactional
    public Sale processFashionSale(Long productId,
                                   Long variantId,
                                   int quantitySold,
                                   BigDecimal customUnitPrice,
                                   String paymentMethod,
                                   String notes,
                                   User cashier) {
        if (quantitySold <= 0) {
            throw new IllegalArgumentException("Quantity sold must be greater than zero.");
        }

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new IllegalArgumentException("Product not found with ID: " + productId));

        FashionVariant variant = null;
        if (variantId != null) {
            variant = variantRepository.findById(variantId)
                    .orElseThrow(() -> new IllegalArgumentException("Variant not found with ID: " + variantId));
        }

        if (variant != null) {
            if (variant.getQuantity() < quantitySold) {
                throw new IllegalStateException("Insufficient stock for variant Size " + variant.getSize() +
                        ", Colour " + variant.getColour() + ". Available: " + variant.getQuantity() + " units.");
            }
            int prevVariantQty = variant.getQuantity();
            int newVariantQty = prevVariantQty - quantitySold;
            variant.setQuantity(newVariantQty);
            variant.setUpdatedAt(LocalDateTime.now());
            variantRepository.save(variant);

            // Record variant stock movement
            StockMovement vMovement = new StockMovement();
            vMovement.setProduct(product);
            vMovement.setVariant(variant);
            vMovement.setVariantSize(variant.getSize());
            vMovement.setVariantColour(variant.getColour());
            vMovement.setMovementType(StockMovement.MovementType.SALE);
            vMovement.setQuantityChange(-quantitySold);
            vMovement.setPreviousQty(prevVariantQty);
            vMovement.setNewQty(newVariantQty);
            vMovement.setReason("Fashion Sale: Size " + variant.getSize() + ", Colour " + variant.getColour());
            vMovement.setPerformedBy(cashier);
            movementRepository.save(vMovement);
        }

        // Deduct from parent product
        int prevProductQty = product.getRemainingQuantity();
        int newProductQty = Math.max(0, prevProductQty - quantitySold);
        product.setRemainingQuantity(newProductQty);
        productRepository.save(product);

        BigDecimal unitPrice = customUnitPrice != null && customUnitPrice.compareTo(BigDecimal.ZERO) > 0
                ? customUnitPrice
                : (variant != null ? variant.getSellingPrice() : product.getUnitPrice());
        BigDecimal totalAmount = unitPrice.multiply(BigDecimal.valueOf(quantitySold));

        Sale sale = new Sale();
        sale.setReceiptNo("FSH-" + System.currentTimeMillis() % 10000000);
        sale.setProduct(product);
        sale.setVariant(variant);
        if (variant != null) {
            sale.setVariantSize(variant.getSize());
            sale.setVariantColour(variant.getColour());
            sale.setCostPrice(variant.getBuyingPrice());
        }
        sale.setQuantitySold(quantitySold);
        sale.setUnitPrice(unitPrice);
        sale.setTotalAmount(totalAmount);
        sale.setPaymentMethod(paymentMethod != null ? paymentMethod : "CASH");
        sale.setCashier(cashier);
        sale.setNotes(notes);
        sale.setCreatedAt(LocalDateTime.now());

        return saleRepository.save(sale);
    }

    // =========================================================================
    // EXCHANGES & RETURNS (e.g. Size 40 for Size 42)
    // =========================================================================

    @Transactional
    public FashionExchange processExchange(Long originalSaleId,
                                           Long returnedVariantId,
                                           int returnedQty,
                                           Long replacementVariantId,
                                           int replacementQty,
                                           String reason,
                                           String paymentMethod,
                                           User authorizedBy) {
        FashionVariant returnedVariant = variantRepository.findById(returnedVariantId)
                .orElseThrow(() -> new IllegalArgumentException("Returned variant not found"));

        FashionVariant replacementVariant = null;
        if (replacementVariantId != null) {
            replacementVariant = variantRepository.findById(replacementVariantId)
                    .orElseThrow(() -> new IllegalArgumentException("Replacement variant not found"));
            if (replacementVariant.getQuantity() < replacementQty) {
                throw new IllegalStateException("Replacement variant out of stock. Available: " + replacementVariant.getQuantity());
            }
        }

        // 1. Restock returned variant
        int rPrev = returnedVariant.getQuantity();
        returnedVariant.setQuantity(rPrev + returnedQty);
        returnedVariant.setUpdatedAt(LocalDateTime.now());
        variantRepository.save(returnedVariant);
        syncParentProductQuantity(returnedVariant.getProduct());

        StockMovement inMove = new StockMovement();
        inMove.setProduct(returnedVariant.getProduct());
        inMove.setVariant(returnedVariant);
        inMove.setVariantSize(returnedVariant.getSize());
        inMove.setVariantColour(returnedVariant.getColour());
        inMove.setMovementType(StockMovement.MovementType.FASHION_EXCHANGE_IN);
        inMove.setQuantityChange(returnedQty);
        inMove.setPreviousQty(rPrev);
        inMove.setNewQty(returnedVariant.getQuantity());
        inMove.setReason("Exchange Return: Size " + returnedVariant.getSize() + ", " + returnedVariant.getColour());
        inMove.setPerformedBy(authorizedBy);
        movementRepository.save(inMove);

        // 2. Reduce replacement variant stock if exchanging
        BigDecimal priceDifference = BigDecimal.ZERO;
        if (replacementVariant != null && replacementQty > 0) {
            int repPrev = replacementVariant.getQuantity();
            replacementVariant.setQuantity(repPrev - replacementQty);
            replacementVariant.setUpdatedAt(LocalDateTime.now());
            variantRepository.save(replacementVariant);
            syncParentProductQuantity(replacementVariant.getProduct());

            StockMovement outMove = new StockMovement();
            outMove.setProduct(replacementVariant.getProduct());
            outMove.setVariant(replacementVariant);
            outMove.setVariantSize(replacementVariant.getSize());
            outMove.setVariantColour(replacementVariant.getColour());
            outMove.setMovementType(StockMovement.MovementType.FASHION_EXCHANGE_OUT);
            outMove.setQuantityChange(-replacementQty);
            outMove.setPreviousQty(repPrev);
            outMove.setNewQty(replacementVariant.getQuantity());
            outMove.setReason("Exchange Out: Size " + replacementVariant.getSize() + ", " + replacementVariant.getColour());
            outMove.setPerformedBy(authorizedBy);
            movementRepository.save(outMove);

            BigDecimal returnedValue = returnedVariant.getSellingPrice().multiply(BigDecimal.valueOf(returnedQty));
            BigDecimal replacementValue = replacementVariant.getSellingPrice().multiply(BigDecimal.valueOf(replacementQty));
            priceDifference = replacementValue.subtract(returnedValue);
        } else {
            // Pure return / refund
            priceDifference = returnedVariant.getSellingPrice().multiply(BigDecimal.valueOf(returnedQty)).negate();
        }

        FashionExchange exchange = new FashionExchange();
        exchange.setExchangeNumber("EXCH-" + System.currentTimeMillis() % 10000000);
        if (originalSaleId != null) {
            saleRepository.findById(originalSaleId).ifPresent(s -> {
                exchange.setOriginalSale(s);
                exchange.setReceiptNo(s.getReceiptNo());
            });
        }
        exchange.setExchangeType(replacementVariant != null ? FashionExchange.ExchangeType.EXCHANGE_DIFFERENT_SIZE : FashionExchange.ExchangeType.RETURN_REFUND);
        exchange.setReturnedVariant(returnedVariant);
        exchange.setReturnedQuantity(returnedQty);
        exchange.setReplacementVariant(replacementVariant);
        exchange.setReplacementQuantity(replacementQty);
        exchange.setPriceDifference(priceDifference);
        exchange.setPaymentMethod(paymentMethod != null ? paymentMethod : "NONE");
        exchange.setReason(reason);
        exchange.setAuthorizedBy(authorizedBy);
        exchange.setCreatedAt(LocalDateTime.now());

        return exchangeRepository.save(exchange);
    }

    // =========================================================================
    // PROCUREMENT / PURCHASES
    // =========================================================================

    public List<FashionSupplier> getSuppliers() {
        return supplierRepository.findByIsActiveTrueOrderByNameAsc();
    }

    public FashionSupplier saveSupplier(FashionSupplier supplier) {
        return supplierRepository.save(supplier);
    }

    public List<FashionPurchaseOrder> getPurchaseOrders() {
        return purchaseOrderRepository.findAllByOrderByCreatedAtDesc();
    }

    @Transactional
    public FashionPurchaseOrder createPurchaseOrder(Long supplierId,
                                                    String invoiceRef,
                                                    String notes,
                                                    List<Map<String, Object>> itemLines,
                                                    User createdBy) {
        FashionSupplier supplier = supplierRepository.findById(supplierId)
                .orElseThrow(() -> new IllegalArgumentException("Supplier not found"));

        FashionPurchaseOrder po = new FashionPurchaseOrder();
        po.setOrderNumber("PO-FSH-" + System.currentTimeMillis() % 10000000);
        po.setSupplier(supplier);
        po.setInvoiceReference(invoiceRef);
        po.setNotes(notes);
        po.setStatus(FashionPurchaseOrder.Status.PENDING);
        po.setPaymentStatus(FashionPurchaseOrder.PaymentStatus.UNPAID);
        po.setCreatedBy(createdBy);
        po.setCreatedAt(LocalDateTime.now());

        BigDecimal total = BigDecimal.ZERO;
        List<FashionPurchaseItem> items = new ArrayList<>();

        for (Map<String, Object> line : itemLines) {
            Long productId = ((Number) line.get("productId")).longValue();
            Product product = productRepository.findById(productId)
                    .orElseThrow(() -> new IllegalArgumentException("Product not found ID: " + productId));

            Long variantId = line.get("variantId") != null ? ((Number) line.get("variantId")).longValue() : null;
            FashionVariant variant = variantId != null ? variantRepository.findById(variantId).orElse(null) : null;

            int qty = ((Number) line.get("quantity")).intValue();
            BigDecimal buyPrice = new BigDecimal(line.get("buyingPrice").toString());
            BigDecimal lineTotal = buyPrice.multiply(BigDecimal.valueOf(qty));
            total = total.add(lineTotal);

            FashionPurchaseItem pi = new FashionPurchaseItem();
            pi.setPurchaseOrder(po);
            pi.setProduct(product);
            pi.setVariant(variant);
            pi.setSize(line.get("size") != null ? line.get("size").toString() : (variant != null ? variant.getSize() : ""));
            pi.setColour(line.get("colour") != null ? line.get("colour").toString() : (variant != null ? variant.getColour() : ""));
            pi.setQuantity(qty);
            pi.setBuyingPrice(buyPrice);
            pi.setLineTotal(lineTotal);
            items.add(pi);
        }

        po.setTotalCost(total);
        po.setItems(items);

        return purchaseOrderRepository.save(po);
    }

    @Transactional
    public FashionPurchaseOrder confirmPurchaseReceipt(Long purchaseOrderId, User user) {
        FashionPurchaseOrder po = purchaseOrderRepository.findById(purchaseOrderId)
                .orElseThrow(() -> new IllegalArgumentException("PO not found"));

        if (po.getStatus() == FashionPurchaseOrder.Status.CONFIRMED_RECEIVED) {
            throw new IllegalStateException("PO is already confirmed and received.");
        }

        for (FashionPurchaseItem item : po.getItems()) {
            Product product = item.getProduct();
            FashionVariant variant = item.getVariant();

            if (variant == null && item.getSize() != null && !item.getSize().isBlank()) {
                // Find or create variant for this product
                variant = addOrUpdateVariant(product.getId(), item.getSize(), item.getColour(),
                        null, item.getBuyingPrice(), product.getUnitPrice(), item.getQuantity(), 2, null, user);
            } else if (variant != null) {
                int prev = variant.getQuantity();
                variant.setQuantity(prev + item.getQuantity());
                variant.setBuyingPrice(item.getBuyingPrice());
                variant.setUpdatedAt(LocalDateTime.now());
                variantRepository.save(variant);

                syncParentProductQuantity(product);

                StockMovement movement = new StockMovement();
                movement.setProduct(product);
                movement.setVariant(variant);
                movement.setVariantSize(variant.getSize());
                movement.setVariantColour(variant.getColour());
                movement.setMovementType(StockMovement.MovementType.FASHION_PURCHASE_RECEIPT);
                movement.setQuantityChange(item.getQuantity());
                movement.setPreviousQty(prev);
                movement.setNewQty(variant.getQuantity());
                movement.setReason("PO Received: " + po.getOrderNumber() + " from " + po.getSupplier().getName());
                movement.setPerformedBy(user);
                movementRepository.save(movement);
            }
        }

        po.setStatus(FashionPurchaseOrder.Status.CONFIRMED_RECEIVED);
        po.setConfirmedAt(LocalDateTime.now());
        return purchaseOrderRepository.save(po);
    }

    // =========================================================================
    // FASHION DASHBOARD METRICS
    // =========================================================================

    public Map<String, Object> getFashionDashboardStats() {
        long totalVariants = variantRepository.countActiveVariants();
        long totalStockQty = variantRepository.sumTotalVariantQuantity();
        BigDecimal totalStockVal = variantRepository.sumTotalVariantStockValue();
        List<FashionVariant> lowStockVariants = variantRepository.findLowStockVariants();
        List<FashionVariant> outOfStockVariants = variantRepository.findOutOfStockVariants();

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalVariants", totalVariants);
        stats.put("totalStockQuantity", totalStockQty);
        stats.put("totalStockValueKsh", totalStockVal != null ? totalStockVal : BigDecimal.ZERO);
        stats.put("lowStockCount", lowStockVariants.size());
        stats.put("outOfStockCount", outOfStockVariants.size());
        stats.put("lowStockVariants", lowStockVariants);
        stats.put("outOfStockVariants", outOfStockVariants);
        stats.put("recentExchanges", exchangeRepository.findAllByOrderByCreatedAtDesc().stream().limit(10).toList());

        return stats;
    }
}
