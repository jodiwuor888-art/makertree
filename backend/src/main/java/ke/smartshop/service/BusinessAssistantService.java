package ke.smartshop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.transaction.Transactional;
import ke.smartshop.entity.Debt;
import ke.smartshop.entity.Product;
import ke.smartshop.entity.Sale;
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
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

/**
 * BusinessAssistantService — AI Business Intelligence Assistant for Shop Admin.
 * Queries actual database records (sales, inventory velocity, debts, low-stock, zero-movement items)
 * and generates accurate, grounded financial and managerial responses.
 */
@Service
public class BusinessAssistantService {

    private static final Logger log = LoggerFactory.getLogger(BusinessAssistantService.class);

    private final ProductRepository productRepository;
    private final SaleRepository saleRepository;
    private final DebtRepository debtRepository;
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
                                    GeminiAIService geminiAIService) {
        this.productRepository = productRepository;
        this.saleRepository = saleRepository;
        this.debtRepository = debtRepository;
        this.geminiAIService = geminiAIService;
    }

    /**
     * Answers an admin's business question using live system data.
     * @Transactional ensures lazy associations (e.g. Sale.getProduct()) are accessible.
     */
    @Transactional
    public Map<String, Object> askAssistant(String question, String adminUsername) {
        if (question == null || question.trim().isBlank()) {
            return Map.of("error", "Question is required");
        }

        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);
        LocalDate startOfWeek = today.minusDays(6); // Last 7 days

        // 1. Gather Live Real-time System Metrics
        List<Product> allProducts = productRepository.findAll();
        List<Product> lowStockProducts = productRepository.findLowStockProducts();
        List<Product> soldOutProducts = productRepository.findByRemainingQuantity(0);
        List<Product> expiringProducts = productRepository.findAllWithExpiryDate();

        // Sales data
        List<Sale> allSales = saleRepository.findByIsReversedFalse();
        List<Sale> thisWeekSales = allSales.stream()
                .filter(s -> !s.getCreatedAt().toLocalDate().isBefore(startOfWeek))
                .collect(Collectors.toList());

        List<Sale> yesterdaySales = allSales.stream()
                .filter(s -> s.getCreatedAt().toLocalDate().isEqual(yesterday))
                .collect(Collectors.toList());

        BigDecimal yesterdayTotal = yesterdaySales.stream()
                .map(Sale::getTotalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<Sale> todaySales = allSales.stream()
                .filter(s -> s.getCreatedAt().toLocalDate().isEqual(today))
                .collect(Collectors.toList());

        BigDecimal todayTotal = todaySales.stream()
                .map(Sale::getTotalAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        // Best sellers this week (by quantity sold)
        Map<Long, Integer> qtyPerProductThisWeek = new HashMap<>();
        Map<Long, BigDecimal> revenuePerProductThisWeek = new HashMap<>();
        Map<Long, String> productNames = new HashMap<>();

        for (Sale s : thisWeekSales) {
            if (s.getProduct() != null) {
                Long pid = s.getProduct().getId();
                qtyPerProductThisWeek.put(pid, qtyPerProductThisWeek.getOrDefault(pid, 0) + s.getQuantitySold());
                revenuePerProductThisWeek.put(pid, revenuePerProductThisWeek.getOrDefault(pid, BigDecimal.ZERO).add(s.getTotalAmount()));
                productNames.put(pid, s.getProduct().getName());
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

        // Products that haven't sold recently (in last 14 days or never)
        LocalDate fourteenDaysAgo = today.minusDays(14);
        Set<Long> soldRecentlyProductIds = allSales.stream()
                .filter(s -> !s.getCreatedAt().toLocalDate().isBefore(fourteenDaysAgo))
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

        // Debt data
        BigDecimal totalOutstandingDebt = debtRepository.getTotalOutstandingBalance();
        if (totalOutstandingDebt == null) totalOutstandingDebt = BigDecimal.ZERO;
        long activeDebtorsCount = debtRepository.countActiveDebtors();
        List<Debt> overdueDebts = debtRepository.findOverdueDebts(today);

        // Total inventory valuation
        BigDecimal totalStockValue = allProducts.stream()
                .map(Product::getTotalRemainingValue)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        int totalUnitsInStock = allProducts.stream()
                .mapToInt(p -> p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0)
                .sum();

        // Fashion & Apparel Segment Metrics — strict separation from general grocery / provisions
        List<Product> fashionProducts = allProducts.stream()
                .filter(p -> {
                    if (Boolean.TRUE.equals(p.getIsFashion()) || Boolean.TRUE.equals(p.getIsFashionProduct())) return true;
                    if (Boolean.FALSE.equals(p.getIsFashion()) || Boolean.FALSE.equals(p.getIsFashionProduct())) return false;
                    return isFashionCategory(p.getCategory());
                })
                .collect(Collectors.toList());

        BigDecimal fashionStockValue = fashionProducts.stream()
                .map(Product::getTotalRemainingValue)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        int totalFashionUnits = fashionProducts.stream()
                .mapToInt(p -> p.getRemainingQuantity() != null ? p.getRemainingQuantity() : 0)
                .sum();

        List<Product> lowStockFashion = fashionProducts.stream()
                .filter(p -> p.getRemainingQuantity() != null && p.getRemainingQuantity() <= (p.getMinStockThreshold() != null ? p.getMinStockThreshold() : 5))
                .collect(Collectors.toList());

        // 2. Build Deterministic Fast Fallback Answer (in case AI key is missing or offline)
        String fallbackAnswer = generateHeuristicAnswer(
                question, today, yesterday, totalUnitsInStock, totalStockValue,
                todayTotal, yesterdayTotal, bestSellersWeek, lowStockProducts,
                soldOutProducts, totalOutstandingDebt, activeDebtorsCount,
                overdueDebts, slowMovingProducts, expiringProducts, allProducts,
                fashionProducts, fashionStockValue, totalFashionUnits, lowStockFashion
        );

        // 3. If Gemini AI is enabled and key is present, generate natural response enriched with data
        String aiAnswer = null;
        if (geminiAIService.isAiEnabled() && apiKey != null && !apiKey.isBlank()) {
            aiAnswer = callGeminiAssistant(
                    question, today, yesterday, totalUnitsInStock, totalStockValue,
                    todayTotal, yesterdayTotal, bestSellersWeek, lowStockProducts,
                    soldOutProducts, totalOutstandingDebt, activeDebtorsCount,
                    overdueDebts, slowMovingProducts, expiringProducts, fallbackAnswer,
                    fashionProducts.size(), totalFashionUnits, fashionStockValue, lowStockFashion.size()
            );
        }

        String finalAnswer = (aiAnswer != null && !aiAnswer.isBlank()) ? aiAnswer : fallbackAnswer;

        // Build Responsive Actions based on query and shop status
        List<Map<String, String>> actions = new ArrayList<>();
        String qLower = question.toLowerCase();

        if (qLower.contains("low") || qLower.contains("run out") || qLower.contains("stock") || qLower.contains("deplet") || qLower.contains("zimeisha") || qLower.contains("chache")) {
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
        if (qLower.contains("sold") || qLower.contains("sale") || qLower.contains("best") || qLower.contains("popular") || qLower.contains("revenue") || qLower.contains("today") || qLower.contains("yesterday") || qLower.contains("mauzo")) {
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
            actions.add(Map.of("label", "Financial Reports", "url", "reports.html", "icon", "bi-file-earmark-bar-graph", "variant", "outline"));
        }

        // Build Responsive Follow-up Prompts
        List<String> followUps = new ArrayList<>();
        if (qLower.contains("low") || qLower.contains("stock")) {
            followUps.add("Which products sold most this week?");
            followUps.add("What is my clothing & fashion stock status?");
            followUps.add("How much debt is still outstanding?");
        } else if (qLower.contains("debt") || qLower.contains("credit")) {
            followUps.add("What were my total sales yesterday?");
            followUps.add("Which items are running low?");
            followUps.add("Which products have not sold recently?");
        } else if (qLower.contains("fashion") || qLower.contains("cloth")) {
            followUps.add("Which items are running low?");
            followUps.add("What were my total sales yesterday?");
            followUps.add("Which products sold most this week?");
        } else {
            followUps.add("Which items are running low?");
            followUps.add("How much debt is still outstanding?");
            followUps.add("What is my clothing & fashion stock status?");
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
                "totalStockValueKSh", totalStockValue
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
            int totalUnits, BigDecimal stockValue,
            BigDecimal todayTotal, BigDecimal yesterdayTotal,
            List<Map<String, Object>> bestSellers,
            List<Product> lowStock, List<Product> soldOut,
            BigDecimal totalDebt, long debtorsCount,
            List<Debt> overdueDebts,
            List<Map<String, Object>> slowMoving,
            List<Product> expiringProducts,
            List<Product> allProducts,
            List<Product> fashionProducts,
            BigDecimal fashionStockValue,
            int totalFashionUnits,
            List<Product> lowStockFashion) {

        String lower = q.toLowerCase();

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
            sb.append("\nTip: You can replenish units directly from the **My Stock** page by clicking the `+Units` icon.");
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
            return String.format(
                    "Your current total shop inventory is valued at **KSh %s**.\n\n" +
                    "- **%d units** in stock across the product catalogue.\n" +
                    "- **%d product(s)** are completely sold out (0 units).\n" +
                    "- **%d product(s)** are running below minimum threshold.\n\n" +
                    "This valuation is based on the current unit selling prices × remaining quantities.",
                    stockValue.toPlainString(), totalUnits,
                    soldOut.size(), lowStock.size()
            );
        }

        // Question: How much debt is still outstanding?
        if (lower.contains("debt") || lower.contains("owe") || lower.contains("credit") || lower.contains("madeni")
                || lower.contains("deni") || lower.contains("wanaodaiwa") || lower.contains("mikopo")) {
            BigDecimal overdueAmt = overdueDebts.stream()
                    .map(Debt::getRemainingBalance)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);

            return String.format(
                    "Total outstanding debt owed to your business is **KSh %s** across **%d active debtor(s)**.\n\n" +
                    "- **Overdue Balances**: %d debt record(s) totaling **KSh %s** have passed their repayment due date.\n" +
                    "- You can manage customer debtors, issue payment receipts, and send reminder statements on the **Debt Management** page.",
                    totalDebt.toPlainString(), debtorsCount, overdueDebts.size(), overdueAmt.toPlainString()
            );
        }

        // Question: Which products have not sold recently / slow moving?
        if (lower.contains("not sold") || lower.contains("slow") || lower.contains("idle") || lower.contains("dormant") || lower.contains("stagnant")
                || lower.contains("hazisongi") || lower.contains("haziuzwi") || lower.contains("zimekaa") || lower.contains("zilizolala")) {
            if (slowMoving.isEmpty()) {
                return "All products in your catalogue with remaining stock have recorded sales in the last 14 days, or you have no excess idle stock.";
            }
            StringBuilder sb = new StringBuilder("Here are products with remaining stock that **have not recorded any sales in the last 14 days**:\n\n");
            for (Map<String, Object> p : slowMoving) {
                sb.append(String.format("- **%s** (%s): %d units currently idle (Selling price: KSh %s)\n",
                        p.get("name"), p.get("category"), p.get("remainingQuantity"), p.get("unitPrice")));
            }
            sb.append("\nRecommendation: Consider running a promotional discount or bundling these items with fast-moving staples.");
            return sb.toString();
        }

        // Question: What were my total sales yesterday?
        if (lower.contains("yesterday") || lower.contains("jana")) {
            return String.format(
                    "Total verified sales recorded yesterday (%s) were **KSh %s**.\n" +
                    "For comparison, today's sales currently stand at **KSh %s**.",
                    yesterday.format(DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy")),
                    yesterdayTotal.toPlainString(),
                    todayTotal.toPlainString()
            );
        }

        // Question: Total sales today / revenue?
        if (lower.contains("today") || lower.contains("revenue") || lower.contains("sales") || lower.contains("leo") || lower.contains("mauzo")) {
            return String.format(
                    "Today's total sales currently amount to **KSh %s**.\n" +
                    "Total current shop stock valuation is **KSh %s** across **%d units** in inventory.",
                    todayTotal.toPlainString(), stockValue.toPlainString(), totalUnits
            );
        }

        // General shop health summary
        return String.format(
                "Here is your current shop business summary as of today (%s):\n\n" +
                "- **Today's Sales**: KSh %s\n" +
                "- **Yesterday's Sales**: KSh %s\n" +
                "- **Total Shop Stock Value**: KSh %s (%d units across %d products)\n" +
                "- **Outstanding Customer Debt**: KSh %s (%d active debtors)\n" +
                "- **Low Stock Alert**: %d item(s) running low, %d item(s) sold out\n\n" +
                "You can ask me specific questions like: *'Which products sold most this week?'*, *'Which items are running low?'*, *'How much debt is still outstanding?'*, *'Which products are expiring soon?'*, or *'What is my total stock value?'*.",
                today.format(DateTimeFormatter.ofPattern("EEEE, d MMMM yyyy")),
                todayTotal.toPlainString(), yesterdayTotal.toPlainString(),
                stockValue.toPlainString(), totalUnits, (lowStock.size() + soldOut.size()),
                totalDebt.toPlainString(), debtorsCount, lowStock.size(), soldOut.size()
        );
    }

    private String callGeminiAssistant(
            String question, LocalDate today, LocalDate yesterday,
            int totalUnits, BigDecimal stockValue,
            BigDecimal todayTotal, BigDecimal yesterdayTotal,
            List<Map<String, Object>> bestSellers,
            List<Product> lowStock, List<Product> soldOut,
            BigDecimal totalDebt, long debtorsCount,
            List<Debt> overdueDebts,
            List<Map<String, Object>> slowMoving,
            List<Product> expiringProducts,
            String heuristicFallback,
            int fashionDesignsCount, int fashionUnitsCount,
            BigDecimal fashionStockValue, int lowStockFashionCount) {

        try {
            String url = baseUrl + "/models/" + textModel + ":generateContent?key=" + apiKey;

            String prompt = String.format("""
                You are the AI Business Assistant for a Kenyan retail shop/duka/supermarket management system.
                The shop administrator has asked: "%s"
                
                Use ONLY the following factual, real-time verified data from the database to formulate your response:
                - Date Today: %s
                - Date Yesterday: %s
                - Today's Total Sales: KSh %s
                - Yesterday's Total Sales: KSh %s
                - Total Remaining Inventory: %d units across catalogue
                - Total Shop Inventory Valuation: KSh %s
                - Clothes & Fashion Inventory: %d designs, %d physical units valued at KSh %s (%d low-stock alert(s))
                - Products Running Low: %s
                - Products Sold Out (0 stock): %s
                - Top Selling Products This Week: %s
                - Slow Moving Products (0 sales in last 14 days): %s
                - Total Outstanding Debt: KSh %s across %d active debtors
                - Overdue Debts Count: %d
                - Products With Expiry Dates (sorted soonest first): %s
                
                Guidelines:
                1. Answer directly and concisely with clear bullet points where appropriate.
                2. Use Kenyan Shillings (KSh) currency format.
                3. Ground all answers strictly in the provided data. Do not invent products or numbers.
                4. Offer a short, practical business insight or recommendation at the end if relevant.
                """,
                question,
                today,
                yesterday,
                todayTotal,
                yesterdayTotal,
                totalUnits,
                stockValue,
                fashionDesignsCount, fashionUnitsCount, (fashionStockValue != null ? fashionStockValue.toPlainString() : "0.00"), lowStockFashionCount,
                lowStock.stream().map(p -> p.getName() + " (" + p.getRemainingQuantity() + " left, min: " + p.getMinStockThreshold() + ")").collect(Collectors.joining(", ")),
                soldOut.stream().map(Product::getName).collect(Collectors.joining(", ")),
                bestSellers.toString(),
                slowMoving.toString(),
                totalDebt,
                debtorsCount,
                overdueDebts.size(),
                expiringProducts.stream().limit(10).map(p -> p.getName() + " (expires: " + p.getExpiryDate() + ", qty: " + p.getRemainingQuantity() + ")").collect(Collectors.joining(", "))
            );

            String requestBody = objectMapper.writeValueAsString(Map.of(
                    "contents", List.of(Map.of(
                            "parts", List.of(Map.of("text", prompt))
                    )),
                    "generationConfig", Map.of(
                            "temperature", 0.3,
                            "maxOutputTokens", 600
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
                String text = root.path("candidates").get(0).path("content").path("parts").get(0).path("text").asText();
                return (text != null && !text.isBlank()) ? text.trim() : heuristicFallback;
            }
        } catch (Exception e) {
            log.error("Error invoking Gemini AI for business assistant: {}", e.getMessage());
            return heuristicFallback;
        }
    }
}
