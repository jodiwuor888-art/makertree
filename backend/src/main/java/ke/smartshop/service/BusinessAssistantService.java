package ke.smartshop.service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import jakarta.transaction.Transactional;
import ke.smartshop.entity.CustomerMoney;
import ke.smartshop.entity.Debt;
import ke.smartshop.entity.Product;
import ke.smartshop.entity.Sale;
import ke.smartshop.repository.CustomerMoneyCollectionRepository;
import ke.smartshop.repository.CustomerMoneyRepository;
import ke.smartshop.repository.DebtRepository;
import ke.smartshop.repository.ProductRepository;
import ke.smartshop.repository.SaleRepository;
import okhttp3.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/**
 * BusinessAssistantService — Tenant-Isolated AI Business Intelligence Assistant.
 * Queries live shop-scoped database records (sales, profit margins, reorder velocity,
 * payment mix, customer debts, clothing & fashion, and customer money held in trust)
 * and generates accurate, grounded executive intelligence and actionable recommendations.
 */
@Service
public class BusinessAssistantService {

    private static final Logger log = LoggerFactory.getLogger(BusinessAssistantService.class);

    private final ProductRepository productRepository;
    private final SaleRepository saleRepository;
    private final DebtRepository debtRepository;
    private final CustomerMoneyRepository customerMoneyRepository;
    private final CustomerMoneyCollectionRepository customerMoneyCollectionRepository;
    private final GeminiAIService geminiAIService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${app.ai.gemini.api-key:}")
    private String apiKey;

    @Value("${app.ai.gemini.base-url}")
    private String baseUrl;

    @Value("${app.ai.gemini.text-model}")
    private String textModel;

    private final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build();

    public BusinessAssistantService(ProductRepository productRepository,
                                    SaleRepository saleRepository,
                                    DebtRepository debtRepository,
                                    CustomerMoneyRepository customerMoneyRepository,
                                    CustomerMoneyCollectionRepository customerMoneyCollectionRepository,
                                    GeminiAIService geminiAIService) {
        this.productRepository = productRepository;
        this.saleRepository = saleRepository;
        this.debtRepository = debtRepository;
        this.customerMoneyRepository = customerMoneyRepository;
        this.customerMoneyCollectionRepository = customerMoneyCollectionRepository;
        this.geminiAIService = geminiAIService;
    }

    @Transactional
    public Map<String, Object> askAssistant(String question, String adminUsername) {
        return askAssistant(question, adminUsername, null, true);
    }

    /**
     * Answers an admin's business question using strictly tenant-isolated live system data.
     */
    @Transactional
    public Map<String, Object> askAssistant(String question, String adminUsername, Long tenantId, boolean isSuperAdmin) {
        if (question == null || question.trim().isBlank()) {
            return Map.of("error", "Question is required");
        }

        Long effectiveTenant = isSuperAdmin ? null : tenantId;
        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);
        LocalDate startOfWeek = today.minusDays(6); // Last 7 days

        // 1. Gather Live Tenant-Scoped Real-time System Metrics
        List<Product> allProducts = (effectiveTenant != null)
                ? productRepository.findByTenantId(effectiveTenant)
                : productRepository.findAll();

        List<Product> lowStockProducts = allProducts.stream()
                .filter(p -> p.getRemainingQuantity() != null && p.getRemainingQuantity() > 0
                        && p.getRemainingQuantity() <= (p.getMinStockThreshold() != null ? p.getMinStockThreshold() : 5))
                .collect(Collectors.toList());

        List<Product> soldOutProducts = allProducts.stream()
                .filter(p -> p.getRemainingQuantity() == null || p.getRemainingQuantity() == 0)
                .collect(Collectors.toList());

        List<Product> expiringProducts = allProducts.stream()
                .filter(p -> p.getExpiryDate() != null)
                .sorted(Comparator.comparing((Product product) -> product.getExpiryDate()))
                .collect(Collectors.toList());

        // Sales data (tenant-scoped)
        List<Sale> allSales = (effectiveTenant != null)
                ? saleRepository.findByTenantIdAndIsReversedFalseOrderByCreatedAtDesc(effectiveTenant)
                : saleRepository.findByIsReversedFalse();

        List<Sale> thisWeekSales = allSales.stream()
                .filter(s -> s.getCreatedAt() != null && !s.getCreatedAt().toLocalDate().isBefore(startOfWeek))
                .collect(Collectors.toList());

        List<Sale> yesterdaySales = allSales.stream()
                .filter(s -> s.getCreatedAt() != null && s.getCreatedAt().toLocalDate().isEqual(yesterday))
                .collect(Collectors.toList());

        BigDecimal yesterdayTotal = yesterdaySales.stream()
                .map(s -> s.getTotalAmount() != null ? s.getTotalAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

        List<Sale> todaySales = allSales.stream()
                .filter(s -> s.getCreatedAt() != null && s.getCreatedAt().toLocalDate().isEqual(today))
                .collect(Collectors.toList());

        BigDecimal todayTotal = todaySales.stream()
                .map(s -> s.getTotalAmount() != null ? s.getTotalAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

        BigDecimal weekTotal = thisWeekSales.stream()
                .map(s -> s.getTotalAmount() != null ? s.getTotalAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

        // Payment mix this week & today
        Map<String, BigDecimal> paymentMixWeek = new LinkedHashMap<>();
        for (Sale s : thisWeekSales) {
            String pm = s.getPaymentMethod() != null ? s.getPaymentMethod().toUpperCase() : "CASH";
            paymentMixWeek.put(pm, paymentMixWeek.getOrDefault(pm, BigDecimal.ZERO)
                    .add(s.getTotalAmount() != null ? s.getTotalAmount() : BigDecimal.ZERO));
        }

        // Best sellers & velocity (base units deducted for multi-pack accuracy)
        Map<Long, Integer> qtyPerProductThisWeek = new HashMap<>();
        Map<Long, BigDecimal> revenuePerProductThisWeek = new HashMap<>();
        Map<Long, String> productNames = new HashMap<>();
        BigDecimal weekEstimatedProfit = BigDecimal.ZERO;

        for (Sale s : thisWeekSales) {
            if (s.getProduct() != null) {
                Product prod = s.getProduct();
                Long pid = prod.getId();
                int unitsMoved = s.getBaseUnitsDeducted() != null ? s.getBaseUnitsDeducted() : s.getQuantitySold();
                qtyPerProductThisWeek.put(pid, qtyPerProductThisWeek.getOrDefault(pid, 0) + unitsMoved);
                revenuePerProductThisWeek.put(pid, revenuePerProductThisWeek.getOrDefault(pid, BigDecimal.ZERO)
                        .add(s.getTotalAmount() != null ? s.getTotalAmount() : BigDecimal.ZERO));
                productNames.put(pid, prod.getName());

                BigDecimal buyCost = prod.getBuyingPrice() != null ? prod.getBuyingPrice() : BigDecimal.ZERO;
                if (buyCost.compareTo(BigDecimal.ZERO) > 0 && s.getTotalAmount() != null) {
                    BigDecimal totalCost = buyCost.multiply(BigDecimal.valueOf(unitsMoved));
                    weekEstimatedProfit = weekEstimatedProfit.add(s.getTotalAmount().subtract(totalCost));
                }
            }
        }

        List<Map<String, Object>> bestSellersWeek = qtyPerProductThisWeek.entrySet().stream()
                .sorted((a, b) -> Integer.compare(b.getValue(), a.getValue()))
                .limit(5)
                .map(e -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("productId", e.getKey());
                    m.put("productName", productNames.get(e.getKey()));
                    m.put("unitsSold", e.getValue());
                    m.put("totalRevenue", revenuePerProductThisWeek.get(e.getKey()));
                    return m;
                })
                .collect(Collectors.toList());

        // Smart Reorder Forecast (14-day demand buffer)
        List<Map<String, Object>> reorderRecommendations = new ArrayList<>();
        List<Product> criticalProducts = new ArrayList<>();
        criticalProducts.addAll(soldOutProducts);
        criticalProducts.addAll(lowStockProducts);
        for (Product p : criticalProducts.stream().limit(8).collect(Collectors.toList())) {
            int weekQty = qtyPerProductThisWeek.getOrDefault(p.getId(), 0);
            int minThresh = p.getMinStockThreshold() != null ? p.getMinStockThreshold() : 5;
            int currentQty = p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0;
            int velocityTarget = (int) Math.ceil((weekQty / 7.0) * 14.0);
            int targetStock = Math.max(minThresh * 2, velocityTarget);
            int recommendedOrder = Math.max(minThresh, targetStock - currentQty);
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("name", p.getName());
            rec.put("currentQty", currentQty);
            rec.put("weekVelocity", weekQty);
            rec.put("recommendedOrder", recommendedOrder);
            rec.put("baseUnit", p.getBaseUnit() != null ? p.getBaseUnit() : "Piece");
            reorderRecommendations.add(rec);
        }

        // Products that haven't sold recently (in last 14 days or never)
        LocalDate fourteenDaysAgo = today.minusDays(14);
        Set<Long> soldRecentlyProductIds = allSales.stream()
                .filter(s -> s.getCreatedAt() != null && !s.getCreatedAt().toLocalDate().isBefore(fourteenDaysAgo))
                .filter(s -> s.getProduct() != null)
                .map(s -> s.getProduct().getId())
                .collect(Collectors.toSet());

        List<Map<String, Object>> slowMovingProducts = allProducts.stream()
                .filter(p -> !soldRecentlyProductIds.contains(p.getId()) && (p.getRemainingQuantity() != null && p.getRemainingQuantity() > 0))
                .limit(7)
                .map(p -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", p.getId());
                    m.put("name", p.getName());
                    m.put("remainingQuantity", p.getRemainingQuantity());
                    m.put("unitPrice", p.getUnitPrice());
                    m.put("category", p.getCategory());
                    return m;
                })
                .collect(Collectors.toList());

        // Debt data (tenant-scoped)
        List<Debt> allDebts = debtRepository.findAllOrderByCreatedAtDesc();
        if (effectiveTenant != null) {
            allDebts = allDebts.stream()
                    .filter(d -> d.getDebtor() != null && (d.getDebtor().getTenant() == null || d.getDebtor().getTenant().getId().equals(effectiveTenant)))
                    .collect(Collectors.toList());
        }
        BigDecimal totalOutstandingDebt = allDebts.stream()
                .map(d -> d.getRemainingBalance() != null ? d.getRemainingBalance() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));
        long activeDebtorsCount = allDebts.stream()
                .filter(d -> d.getRemainingBalance() != null && d.getRemainingBalance().compareTo(BigDecimal.ZERO) > 0 && d.getDebtor() != null)
                .map(d -> d.getDebtor().getId())
                .distinct()
                .count();
        List<Debt> overdueDebts = allDebts.stream()
                .filter(d -> d.getDueDate() != null && d.getDueDate().isBefore(today)
                        && d.getRemainingBalance() != null && d.getRemainingBalance().compareTo(BigDecimal.ZERO) > 0)
                .collect(Collectors.toList());

        // Customer Money Held in Trust (tenant-scoped)
        BigDecimal totalMoneyHeld = (effectiveTenant != null)
                ? customerMoneyRepository.sumTenantMoneyHeld(effectiveTenant)
                : customerMoneyRepository.sumAllMoneyHeld();
        if (totalMoneyHeld == null) totalMoneyHeld = BigDecimal.ZERO;

        long unclaimedMoneyCount = (effectiveTenant != null)
                ? customerMoneyRepository.countTenantByStatus(effectiveTenant, CustomerMoney.Status.UNCLAIMED)
                : customerMoneyRepository.countAllByStatus(CustomerMoney.Status.UNCLAIMED);

        long partialMoneyCount = (effectiveTenant != null)
                ? customerMoneyRepository.countTenantByStatus(effectiveTenant, CustomerMoney.Status.PARTIALLY_COLLECTED)
                : customerMoneyRepository.countAllByStatus(CustomerMoney.Status.PARTIALLY_COLLECTED);

        BigDecimal todayMoneyCollected = (effectiveTenant != null)
                ? customerMoneyCollectionRepository.sumTenantAmountCollectedBetween(effectiveTenant, today.atStartOfDay(), today.atTime(LocalTime.MAX))
                : customerMoneyCollectionRepository.sumAllAmountCollectedBetween(today.atStartOfDay(), today.atTime(LocalTime.MAX));
        if (todayMoneyCollected == null) todayMoneyCollected = BigDecimal.ZERO;

        // Total inventory retail & cost valuation
        BigDecimal totalStockValue = allProducts.stream()
                .map(product -> product.getTotalRemainingValue())
                .reduce(BigDecimal.ZERO, (total, value) -> total.add(value));

        BigDecimal totalCostValue = allProducts.stream()
                .map(p -> {
                    BigDecimal buy = p.getBuyingPrice() != null ? p.getBuyingPrice() : BigDecimal.ZERO;
                    int rem = p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0;
                    return buy.multiply(BigDecimal.valueOf(rem));
                })
                .reduce(BigDecimal.ZERO, (total, value) -> total.add(value));

        int totalUnitsInStock = allProducts.stream()
                .mapToInt(p -> p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0)
                .sum();

        long multiPackCount = allProducts.stream()
                .filter(p -> "MULTIPLE_OPTIONS".equalsIgnoreCase(p.getSellingMethod()))
                .count();

        // Fashion & Apparel Segment Metrics — strict separation from general grocery / provisions
        List<Product> fashionProducts = allProducts.stream()
                .filter(p -> {
                    if (Boolean.TRUE.equals(p.getIsFashion()) || Boolean.TRUE.equals(p.getIsFashionProduct())) return true;
                    if (Boolean.FALSE.equals(p.getIsFashion()) || Boolean.FALSE.equals(p.getIsFashionProduct())) return false;
                    return isFashionCategory(p.getCategory());
                })
                .collect(Collectors.toList());

        BigDecimal fashionStockValue = fashionProducts.stream()
                .map(product -> product.getTotalRemainingValue())
                .reduce(BigDecimal.ZERO, (total, value) -> total.add(value));

        int totalFashionUnits = fashionProducts.stream()
                .mapToInt(p -> p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0)
                .sum();

        List<Product> lowStockFashion = fashionProducts.stream()
                .filter(p -> p.getRemainingQuantity() != null && p.getRemainingQuantity() <= (p.getMinStockThreshold() != null ? p.getMinStockThreshold() : 5))
                .collect(Collectors.toList());

        // 2. Build Deterministic Intelligence Answer
        String fallbackAnswer = generateHeuristicAnswer(
                question, today, yesterday, totalUnitsInStock, totalStockValue, totalCostValue,
                todayTotal, yesterdayTotal, weekTotal, weekEstimatedProfit, paymentMixWeek,
                bestSellersWeek, lowStockProducts, soldOutProducts, reorderRecommendations,
                totalOutstandingDebt, activeDebtorsCount, overdueDebts,
                slowMovingProducts, expiringProducts, allProducts,
                fashionProducts, fashionStockValue, totalFashionUnits, lowStockFashion,
                totalMoneyHeld, unclaimedMoneyCount, partialMoneyCount, todayMoneyCollected, multiPackCount
        );

        // 3. If Gemini AI is enabled and key is present, synthesize rich natural-language executive insight
        String aiAnswer = null;
        if (geminiAIService.isAiEnabled() && apiKey != null && !apiKey.isBlank()) {
            aiAnswer = callGeminiAssistant(
                    question, today, yesterday, totalUnitsInStock, totalStockValue, totalCostValue,
                    todayTotal, yesterdayTotal, weekTotal, weekEstimatedProfit, paymentMixWeek,
                    bestSellersWeek, lowStockProducts, soldOutProducts, reorderRecommendations,
                    totalOutstandingDebt, activeDebtorsCount, overdueDebts,
                    slowMovingProducts, expiringProducts, fallbackAnswer,
                    fashionProducts.size(), totalFashionUnits, fashionStockValue, lowStockFashion.size(),
                    totalMoneyHeld, unclaimedMoneyCount, partialMoneyCount, todayMoneyCollected
            );
        }

        String finalAnswer = (aiAnswer != null && !aiAnswer.isBlank()) ? aiAnswer : fallbackAnswer;

        // Build Responsive Actions based on query and shop status
        List<Map<String, String>> actions = new ArrayList<>();
        String qLower = question.toLowerCase();

        if (qLower.contains("customer money") || qLower.contains("left behind") || qLower.contains("unclaimed")
                || qLower.contains("collection") || qLower.contains("held") || qLower.contains("chenji") || qLower.contains("pesa ya mteja")) {
            actions.add(Map.of("label", "Open Customer Money Ledger", "url", "customer-money.html", "icon", "bi-safe2-fill", "variant", "warning"));
            actions.add(Map.of("label", "View Money Reports", "url", "reports.html", "icon", "bi-file-earmark-bar-graph", "variant", "outline"));
        }
        if (qLower.contains("low") || qLower.contains("run out") || qLower.contains("stock") || qLower.contains("restock") || qLower.contains("reorder") || qLower.contains("deplet") || qLower.contains("zimeisha") || qLower.contains("chache")) {
            actions.add(Map.of("label", "Restock in General Stock", "url", "stock.html", "icon", "bi-box-seam", "variant", "primary"));
            actions.add(Map.of("label", "Add New Product", "url", "add-item.html", "icon", "bi-plus-circle", "variant", "outline"));
        }
        if (qLower.contains("fashion") || qLower.contains("cloth") || qLower.contains("shoe") || qLower.contains("dress") || qLower.contains("shirt") || qLower.contains("apparel") || qLower.contains("nguo") || qLower.contains("viatu")) {
            actions.add(Map.of("label", "Open Clothing & Fashion", "url", "fashion.html", "icon", "bi-tag-fill", "variant", "info"));
            actions.add(Map.of("label", "Add Fashion Item", "url", "add-fashion.html", "icon", "bi-plus-circle-fill", "variant", "outline"));
        }
        if (qLower.contains("debt") || qLower.contains("owe") || qLower.contains("credit") || qLower.contains("madeni") || qLower.contains("deni")) {
            actions.add(Map.of("label", "Manage Customer Debts", "url", "debts.html", "icon", "bi-wallet2", "variant", "danger"));
        }
        if (qLower.contains("sold") || qLower.contains("sale") || qLower.contains("best") || qLower.contains("popular") || qLower.contains("revenue") || qLower.contains("profit") || qLower.contains("margin") || qLower.contains("mpesa") || qLower.contains("payment") || qLower.contains("today") || qLower.contains("yesterday") || qLower.contains("mauzo")) {
            actions.add(Map.of("label", "Record New Sale", "url", "record-sale.html", "icon", "bi-cart-check-fill", "variant", "success"));
            actions.add(Map.of("label", "View Sales History", "url", "sales-history.html", "icon", "bi-receipt", "variant", "outline"));
            actions.add(Map.of("label", "Generate Stock Report", "url", "reports.html", "icon", "bi-file-earmark-bar-graph", "variant", "outline"));
        }
        if (qLower.contains("expir") || qLower.contains("slow") || qLower.contains("idle") || qLower.contains("stagnant") || qLower.contains("worth") || qLower.contains("valuation")) {
            actions.add(Map.of("label", "Stock Valuation & Reports", "url", "reports.html", "icon", "bi-graph-down", "variant", "warning"));
        }
        if (actions.isEmpty()) {
            actions.add(Map.of("label", "Check General Stock", "url", "stock.html", "icon", "bi-box-seam", "variant", "primary"));
            actions.add(Map.of("label", "Record Sale", "url", "record-sale.html", "icon", "bi-cart-check-fill", "variant", "success"));
            actions.add(Map.of("label", "Customer Money", "url", "customer-money.html", "icon", "bi-safe2-fill", "variant", "warning"));
        }

        // Build Responsive Follow-up Prompts
        List<String> followUps = new ArrayList<>();
        if (qLower.contains("customer money") || qLower.contains("unclaimed")) {
            followUps.add("What is my profit margin & weekly sales?");
            followUps.add("What should I reorder today?");
            followUps.add("How much debt is still outstanding?");
        } else if (qLower.contains("low") || qLower.contains("stock") || qLower.contains("reorder")) {
            followUps.add("Which products sold most this week?");
            followUps.add("How much customer money is held in trust?");
            followUps.add("What is my clothing & fashion stock status?");
        } else if (qLower.contains("debt") || qLower.contains("credit")) {
            followUps.add("How much customer money is held in trust?");
            followUps.add("What is my payment method breakdown?");
            followUps.add("What should I reorder today?");
        } else {
            followUps.add("What should I reorder today?");
            followUps.add("How much customer money is held in trust?");
            followUps.add("What is my profit margin & weekly sales?");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("question", question);
        result.put("answer", finalAnswer);
        result.put("generatedAt", LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        result.put("dataGrounded", true);
        result.put("actions", actions);
        result.put("followUpPrompts", followUps);
        result.put("quickMetrics", Map.of(
                "todaySalesKSh", todayTotal,
                "yesterdaySalesKSh", yesterdayTotal,
                "totalOutstandingDebtKSh", totalOutstandingDebt,
                "lowStockCount", lowStockProducts.size(),
                "totalStockValueKSh", totalStockValue,
                "customerMoneyHeldKSh", totalMoneyHeld
        ));

        return result;
    }

    private boolean isFashionCategory(String cat) {
        if (cat == null) return false;
        String lower = cat.toLowerCase();
        String[] keywords = {"cloth", "shoe", "wear", "jacket", "sandal", "fashion", "trouser", "shirt", "dress", "sneaker", "handbag", "backpack", "belt", "apparel", "boot", "heel", "skirt", "hoodie", "coat"};
        for (String k : keywords) {
            if (lower.contains(k)) return true;
        }
        return false;
    }

    private String generateHeuristicAnswer(
            String q, LocalDate today, LocalDate yesterday,
            int totalUnits, BigDecimal stockValue, BigDecimal costValue,
            BigDecimal todayTotal, BigDecimal yesterdayTotal, BigDecimal weekTotal, BigDecimal weekProfit,
            Map<String, BigDecimal> paymentMixWeek,
            List<Map<String, Object>> bestSellers,
            List<Product> lowStock, List<Product> soldOut,
            List<Map<String, Object>> reorderRecommendations,
            BigDecimal totalDebt, long debtorsCount,
            List<Debt> overdueDebts,
            List<Map<String, Object>> slowMoving,
            List<Product> expiringProducts,
            List<Product> allProducts,
            List<Product> fashionProducts,
            BigDecimal fashionStockValue,
            int totalFashionUnits,
            List<Product> lowStockFashion,
            BigDecimal totalMoneyHeld,
            long unclaimedMoneyCount,
            long partialMoneyCount,
            BigDecimal todayMoneyCollected,
            long multiPackCount) {

        String lower = q.toLowerCase();

        // Question: Customer Money Left Behind / Unclaimed Money?
        if (lower.contains("customer money") || lower.contains("left behind") || lower.contains("unclaimed")
                || lower.contains("collection") || lower.contains("held") || lower.contains("chenji") || lower.contains("pesa ya mteja")) {
            return String.format(
                    "### 💰 Customer Money Held in Trust:\n\n" +
                    "- **Total Money Currently Held (Awaiting Collection)**: **KSh %s**\n" +
                    "- **Unclaimed Customer Records**: %d record(s)\n" +
                    "- **Partially Collected Records**: %d record(s)\n" +
                    "- **Total Released to Customers Today**: **KSh %s**\n\n" +
                    "Note: These funds are customer liabilities and do not inflate sales revenue or modify inventory stock.",
                    totalMoneyHeld.toPlainString(), unclaimedMoneyCount, partialMoneyCount, todayMoneyCollected.toPlainString()
            );
        }

        // Question: Smart Reorder Forecast?
        if (lower.contains("reorder") || lower.contains("restock") || lower.contains("order") || lower.contains("nunua")) {
            if (reorderRecommendations.isEmpty()) {
                return "✅ All products are well above minimum thresholds. No urgent restocking is needed right now.";
            }
            StringBuilder sb = new StringBuilder("### 📦 Smart 14-Day Restock Forecast:\n\n");
            for (Map<String, Object> rec : reorderRecommendations) {
                sb.append(String.format("- **%s**: Current **%s** %s (7-day velocity: %s) → Recommend ordering **+%s %s**\n",
                        rec.get("name"), rec.get("currentQty"), rec.get("baseUnit"),
                        rec.get("weekVelocity"), rec.get("recommendedOrder"), rec.get("baseUnit")));
            }
            return sb.toString();
        }

        // Question: Profit Margin / Payment Method Breakdown?
        if (lower.contains("profit") || lower.contains("margin") || lower.contains("faida") || lower.contains("payment") || lower.contains("mpesa") || lower.contains("cash")) {
            BigDecimal estShelfProfit = stockValue.subtract(costValue).max(BigDecimal.ZERO);
            StringBuilder sb = new StringBuilder();
            sb.append(String.format("### 📊 Weekly Revenue, Profit & Payment Mix:\n\n" +
                    "- **7-Day Verified Revenue**: **KSh %s**\n" +
                    "- **Estimated 7-Day Gross Profit**: **KSh %s**\n" +
                    "- **Shelf Inventory Valuation**: KSh %s Retail vs KSh %s Cost (**KSh %s** est. margin)\n\n" +
                    "**Payment Method Breakdown (7 Days)**:\n",
                    weekTotal.toPlainString(), weekProfit.toPlainString(),
                    stockValue.toPlainString(), costValue.toPlainString(), estShelfProfit.toPlainString()));
            if (paymentMixWeek.isEmpty()) {
                sb.append("- No sales recorded in the past 7 days.\n");
            } else {
                paymentMixWeek.forEach((method, amt) ->
                    sb.append(String.format("- **%s**: KSh %s\n", method, amt.toPlainString()))
                );
            }
            return sb.toString();
        }

        // Question: Fashion / Clothing / Shoes inventory?
        if (lower.contains("fashion") || lower.contains("cloth") || lower.contains("shoe") || lower.contains("dress")
                || lower.contains("shirt") || lower.contains("trouser") || lower.contains("wear") || lower.contains("apparel")
                || lower.contains("nguo") || lower.contains("viatu") || lower.contains("raba") || lower.contains("sandal")) {
            if (fashionProducts.isEmpty()) {
                return "You currently have no Clothing & Fashion items registered. You can add apparel, shoes, and fashion accessories on the **Add Fashion Item** page.";
            }
            StringBuilder sb = new StringBuilder();
            sb.append(String.format("### 👗 Clothing & Fashion Segment Overview:\n\n" +
                    "- **Total Fashion Items**: %d designs in catalogue\n" +
                    "- **Total Physical Stock**: %d garments / pairs in store\n" +
                    "- **Fashion Retail Valuation**: **KSh %s**\n" +
                    "- **Low Stock Alerts**: %d fashion item(s) below threshold\n\n",
                    fashionProducts.size(), totalFashionUnits, fashionStockValue.toPlainString(), lowStockFashion.size()));

            if (!lowStockFashion.isEmpty()) {
                sb.append("⚠️ **Apparel Requiring Replenishment**:\n");
                for (Product p : lowStockFashion) {
                    String variant = (p.getSize() != null ? "Size " + p.getSize() : "") + (p.getColor() != null ? " • " + p.getColor() : "");
                    sb.append(String.format("- **%s** (%s): %d units remaining (Min: %d)\n",
                            p.getName(), variant.isEmpty() ? p.getCategory() : variant, p.getRemainingQuantity(), p.getMinStockThreshold() != null ? p.getMinStockThreshold() : 5));
                }
            }
            sb.append("\nYou can view detailed apparel reports under **Reports > Clothes & Fashion Report**.");
            return sb.toString();
        }

        // Question: Which products sold most this week / best sellers?
        if (lower.contains("sold most") || lower.contains("best sell") || lower.contains("top sell") || lower.contains("popular")
                || lower.contains("zilizouzwa") || lower.contains("inayouzwa") || lower.contains("maarufu") || lower.contains("ziliuzwa")) {
            if (bestSellers.isEmpty()) {
                return "No sales transactions have been recorded in the past 7 days yet. Once cashiers record sales at POS, your top sellers will appear here.";
            }
            StringBuilder sb = new StringBuilder("Here are the top-selling products for the past 7 days:\n\n");
            int rank = 1;
            for (Map<String, Object> item : bestSellers) {
                sb.append(String.format("%d. **%s**: %d units sold (Revenue: KSh %s)\n",
                        rank++, item.get("productName"), item.get("unitsSold"), item.get("totalRevenue")));
            }
            return sb.toString();
        }

        // Question: Which items are running low / low stock?
        if (lower.contains("low") || lower.contains("run out") || lower.contains("threshold") || lower.contains("deplet")
                || lower.contains("zimeisha") || lower.contains("zimebaki chache") || lower.contains("hisa ndogo") || lower.contains("pungua")) {
            if (lowStock.isEmpty() && soldOut.isEmpty()) {
                return "Good news! All catalogue items are currently above their minimum threshold. No products are running critically low right now.";
            }
            StringBuilder sb = new StringBuilder();
            if (!lowStock.isEmpty()) {
                sb.append(String.format("You have **%d product(s) running low on stock**:\n\n", lowStock.size()));
                for (Product p : lowStock) {
                    sb.append(String.format("- **%s**: Only **%d unit(s) remaining** (Minimum threshold: %d)\n",
                            p.getName(), p.getRemainingQuantity(), p.getMinStockThreshold()));
                }
            }
            if (!soldOut.isEmpty()) {
                sb.append(String.format("\nAdditionally, **%d product(s) are completely sold out (0 units)**:\n", soldOut.size()));
                for (Product p : soldOut) {
                    sb.append(String.format("- **%s** (0 remaining)\n", p.getName()));
                }
            }
            sb.append("\nTip: Ask *'What should I reorder today?'* for 14-day demand restock quantities.");
            return sb.toString();
        }

        // Question: Expiring products / near expiry?
        if (lower.contains("expir") || lower.contains("expire") || lower.contains("near expiry") || lower.contains("expiry")
                || lower.contains("kuharibika") || lower.contains("muda") || lower.contains("tarehe")) {
            if (expiringProducts.isEmpty()) {
                return "No products currently have an expiry date set in the catalogue.";
            }
            LocalDate soon = today.plusDays(30);
            List<Product> expiringSoon = expiringProducts.stream()
                    .filter(p -> p.getExpiryDate() != null && !p.getExpiryDate().isAfter(soon))
                    .collect(Collectors.toList());
            List<Product> alreadyExpired = expiringProducts.stream()
                    .filter(p -> p.getExpiryDate() != null && p.getExpiryDate().isBefore(today))
                    .collect(Collectors.toList());
            StringBuilder sb = new StringBuilder();
            if (!alreadyExpired.isEmpty()) {
                sb.append(String.format("⚠️ **%d product(s) have ALREADY EXPIRED** and should be removed from shelves immediately:\n\n", alreadyExpired.size()));
                for (Product p : alreadyExpired) {
                    sb.append(String.format("- **%s** — expired on **%s** (%d units remaining)\n",
                            p.getName(), p.getExpiryDate(), p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0));
                }
                sb.append("\n");
            }
            if (!expiringSoon.isEmpty()) {
                sb.append(String.format("📅 **%d product(s) will expire within 30 days**:\n\n", expiringSoon.size()));
                for (Product p : expiringSoon) {
                    if (p.getExpiryDate() != null && !p.getExpiryDate().isBefore(today)) {
                        sb.append(String.format("- **%s** — expires on **%s** (%d units remaining)\n",
                                p.getName(), p.getExpiryDate(), p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0));
                    }
                }
            }
            if (sb.length() == 0) {
                sb.append(String.format("All %d tracked products with expiry dates are good for the next 30 days.", expiringProducts.size()));
            } else {
                sb.append("\nYou can view all expiry information on the **Expiry Tracker** page.");
            }
            return sb.toString();
        }

        // Question: Total stock value / inventory valuation?
        if (lower.contains("stock value") || lower.contains("inventory value") || lower.contains("worth") || lower.contains("valuation")
                || lower.contains("thamani") || lower.contains("mali") || lower.contains("bei ya duka")) {
            BigDecimal estMargin = stockValue.subtract(costValue).max(BigDecimal.ZERO);
            return String.format(
                    "Your current total shop inventory is valued at **KSh %s** (Wholesale cost: KSh %s | Est. margin: **KSh %s**).\n\n" +
                    "- **%d units** in stock across **%d products** (%d using Multi-Pack Method B options).\n" +
                    "- **%d product(s)** sold out | **%d product(s)** below minimum threshold.",
                    stockValue.toPlainString(), costValue.toPlainString(), estMargin.toPlainString(),
                    totalUnits, allProducts.size(), multiPackCount, soldOut.size(), lowStock.size()
            );
        }

        // Question: How much debt is still outstanding?
        if (lower.contains("debt") || lower.contains("owe") || lower.contains("credit") || lower.contains("madeni")
                || lower.contains("deni") || lower.contains("wanaodaiwa") || lower.contains("mikopo")) {
            BigDecimal overdueAmt = overdueDebts.stream()
                    .map(debt -> debt.getRemainingBalance())
                    .reduce(BigDecimal.ZERO, (total, amount) -> total.add(amount));

            return String.format(
                    "Total outstanding debt owed to your business is **KSh %s** across **%d active debtor(s)**.\n\n" +
                    "- **Overdue Balances**: %d debt record(s) totaling **KSh %s** have passed their repayment due date.\n" +
                    "- Manage customer debtors, payment receipts, and overdue statements on the **Debt Management** page.",
                    totalDebt.toPlainString(), debtorsCount, overdueDebts.size(), overdueAmt.toPlainString()
            );
        }

        // Question: Which products have not sold recently / slow moving?
        if (lower.contains("not sold") || lower.contains("slow") || lower.contains("idle") || lower.contains("dormant") || lower.contains("stagnant")
                || lower.contains("hazisongi") || lower.contains("haziuzwi") || lower.contains("zimekaa") || lower.contains("zilizolala")) {
            if (slowMoving.isEmpty()) {
                return "All products in your catalogue with remaining stock have recorded sales in the last 14 days.";
            }
            StringBuilder sb = new StringBuilder("Products with remaining stock that **have not sold in the last 14 days**:\n\n");
            for (Map<String, Object> p : slowMoving) {
                sb.append(String.format("- **%s** (%s): %d units idle (Price: KSh %s)\n",
                        p.get("name"), p.get("category"), p.get("remainingQuantity"), p.get("unitPrice")));
            }
            sb.append("\nRecommendation: Consider enabling **Method B: Multiple Selling Options** bundle deals to boost turnover.");
            return sb.toString();
        }

        // Question: What were my total sales yesterday?
        if (lower.contains("yesterday") || lower.contains("jana")) {
            return String.format(
                    "Total verified sales recorded yesterday (%s) were **KSh %s**.\n" +
                    "For comparison, today's sales stand at **KSh %s** (7-day total: **KSh %s**).",
                    yesterday.format(DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy")),
                    yesterdayTotal.toPlainString(),
                    todayTotal.toPlainString(),
                    weekTotal.toPlainString()
            );
        }

        // Question: Total sales today / revenue?
        if (lower.contains("today") || lower.contains("revenue") || lower.contains("sales") || lower.contains("leo") || lower.contains("mauzo")) {
            return String.format(
                    "Today's total sales amount to **KSh %s** (7-day revenue: **KSh %s** | Est. profit: **KSh %s**).\n" +
                    "Total current shop stock valuation is **KSh %s** across **%d units**.",
                    todayTotal.toPlainString(), weekTotal.toPlainString(), weekProfit.toPlainString(),
                    stockValue.toPlainString(), totalUnits
            );
        }

        // General executive shop health summary
        return String.format(
                "Here is your live shop executive summary (%s):\n\n" +
                "- **Today's Sales**: KSh %s | **Yesterday**: KSh %s | **7-Day Revenue**: KSh %s\n" +
                "- **Shop Stock Value**: KSh %s (%d units across %d products)\n" +
                "- **Outstanding Customer Debt**: KSh %s (%d active debtors)\n" +
                "- **Customer Money Held in Trust**: KSh %s (%d unclaimed, %d partial)\n" +
                "- **Stock Alerts**: %d running low, %d sold out",
                today.format(DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy")),
                todayTotal.toPlainString(), yesterdayTotal.toPlainString(), weekTotal.toPlainString(),
                stockValue.toPlainString(), totalUnits, allProducts.size(),
                totalDebt.toPlainString(), debtorsCount,
                totalMoneyHeld.toPlainString(), unclaimedMoneyCount, partialMoneyCount,
                lowStock.size(), soldOut.size()
        );
    }

    private String callGeminiAssistant(
            String question, LocalDate today, LocalDate yesterday,
            int totalUnits, BigDecimal stockValue, BigDecimal costValue,
            BigDecimal todayTotal, BigDecimal yesterdayTotal, BigDecimal weekTotal, BigDecimal weekProfit,
            Map<String, BigDecimal> paymentMixWeek,
            List<Map<String, Object>> bestSellers,
            List<Product> lowStock, List<Product> soldOut,
            List<Map<String, Object>> reorderRecommendations,
            BigDecimal totalDebt, long debtorsCount,
            List<Debt> overdueDebts,
            List<Map<String, Object>> slowMoving,
            List<Product> expiringProducts,
            String heuristicFallback,
            int fashionDesignsCount, int fashionUnitsCount,
            BigDecimal fashionStockValue, int lowStockFashionCount,
            BigDecimal totalMoneyHeld, long unclaimedMoneyCount,
            long partialMoneyCount, BigDecimal todayMoneyCollected) {

        try {
            String url = baseUrl + "/models/" + textModel + ":generateContent?key=" + apiKey;

            String prompt = String.format("""
                You are the AI Business Intelligence Executive for a Kenyan retail shop management system.
                The user asked: "%s"
                
                Use ONLY these factual, shop-scoped live database metrics:
                - Date Today: %s | Yesterday: %s
                - Today's Sales: KSh %s | Yesterday's Sales: KSh %s | 7-Day Sales: KSh %s | Est. 7-Day Gross Profit: KSh %s
                - Payment Mix (7 Days): %s
                - Inventory: %d units valued at KSh %s retail (wholesale cost KSh %s)
                - Clothes & Fashion Segment: %d designs, %d units valued at KSh %s (%d low-stock alerts)
                - Products Running Low: %s
                - Products Sold Out: %s
                - 14-Day Reorder Recommendations: %s
                - Top Sellers (7 Days): %s
                - Slow Moving (14 Days 0 sales): %s
                - Outstanding Customer Debt: KSh %s across %d debtors (%d overdue)
                - Customer Money Held in Trust (liability, NOT revenue): KSh %s (%d unclaimed, %d partial, KSh %s released today)
                - Expiring Products: %s
                
                Guidelines:
                1. Be concise, accurate, and structured with bullet points.
                2. Use Kenyan Shillings (KSh) format.
                3. Never invent figures or mix Customer Money Held with Sales Revenue.
                4. Provide 1 actionable shop management recommendation at the end.
                """,
                question, today, yesterday,
                todayTotal, yesterdayTotal, weekTotal, weekProfit,
                paymentMixWeek.toString(),
                totalUnits, stockValue, costValue,
                fashionDesignsCount, fashionUnitsCount, (fashionStockValue != null ? fashionStockValue.toPlainString() : "0.00"), lowStockFashionCount,
                lowStock.stream().map(p -> p.getName() + " (" + p.getRemainingQuantity() + " left, min: " + p.getMinStockThreshold() + ")").collect(Collectors.joining(", ")),
                soldOut.stream().map(product -> product.getName()).collect(Collectors.joining(", ")),
                reorderRecommendations.toString(),
                bestSellers.toString(),
                slowMoving.toString(),
                totalDebt, debtorsCount, overdueDebts.size(),
                totalMoneyHeld, unclaimedMoneyCount, partialMoneyCount, todayMoneyCollected,
                expiringProducts.stream().limit(10).map(p -> p.getName() + " (expires: " + p.getExpiryDate() + ", qty: " + p.getRemainingQuantity() + ")").collect(Collectors.joining(", "))
            );

            String requestBody = objectMapper.writeValueAsString(Map.of(
                    "contents", List.of(Map.of(
                            "parts", List.of(Map.of("text", prompt))
                    )),
                    "generationConfig", Map.of(
                            "temperature", 0.3,
                            "maxOutputTokens", 700
                    )
            ));

            Request request = new Request.Builder()
                    .url(url)
                    .post(RequestBody.create(requestBody, MediaType.parse("application/json")))
                    .build();

            try (Response response = httpClient.newCall(request).execute()) {
                if (!response.isSuccessful()) {
                    log.warn("Gemini Assistant API returned code {}", response.code());
                    return heuristicFallback;
                }
                String body = response.body().string();
                JsonNode root = objectMapper.readTree(body);
                String text = root.path("candidates").get(0).path("content").path("parts").get(0).path("text").asString();
                return (text != null && !text.isBlank()) ? text.trim() : heuristicFallback;
            }
        } catch (Exception e) {
            log.error("Error invoking Gemini AI for business assistant: {}", e.getMessage());
            return heuristicFallback;
        }
    }
}
