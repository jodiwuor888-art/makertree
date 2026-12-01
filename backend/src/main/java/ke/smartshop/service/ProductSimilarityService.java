package ke.smartshop.service;

import ke.smartshop.entity.Product;
import ke.smartshop.repository.ProductRepository;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.*;
import java.util.stream.Collectors;

/**
 * ProductSimilarityService
 * Evaluates duplicate & similarity scores between candidate input
 * (name, brand, packaging, description, category, subcategory)
 * and existing catalog items before registration.
 */
@Service
public class ProductSimilarityService {

    private final ProductRepository productRepository;

    public ProductSimilarityService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    public static class SimilarityMatch {
        private final Long id;
        private final String name;
        private final String brand;
        private final String category;
        private final String subcategory;
        private final String packagingType;
        private final String description;
        private final BigDecimal unitPrice;
        private final Integer remainingQuantity;
        private final String imageUrl;
        private final double similarityScore; // 0 to 100%
        private final List<String> matchReasons;
        private final String riskLevel; // EXACT_DUPLICATE, HIGH_SIMILARITY, MODERATE_SIMILARITY

        public SimilarityMatch(Product p, double similarityScore, List<String> matchReasons) {
            this.id = p.getId();
            this.name = p.getName();
            this.brand = p.getBrand();
            this.category = p.getCategory();
            this.subcategory = p.getSubcategory();
            this.packagingType = p.getPackagingType();
            this.description = p.getDescription();
            this.unitPrice = p.getUnitPrice();
            this.remainingQuantity = p.getRemainingQuantity();
            this.imageUrl = p.getImageUrl();
            this.similarityScore = Math.round(similarityScore * 10.0) / 10.0;
            this.matchReasons = matchReasons;

            if (similarityScore >= 90.0) {
                this.riskLevel = "EXACT_DUPLICATE";
            } else if (similarityScore >= 65.0) {
                this.riskLevel = "HIGH_SIMILARITY";
            } else {
                this.riskLevel = "MODERATE_SIMILARITY";
            }
        }

        public Long getId() { return id; }
        public String getName() { return name; }
        public String getBrand() { return brand; }
        public String getCategory() { return category; }
        public String getSubcategory() { return subcategory; }
        public String getPackagingType() { return packagingType; }
        public String getDescription() { return description; }
        public BigDecimal getUnitPrice() { return unitPrice; }
        public Integer getRemainingQuantity() { return remainingQuantity; }
        public String getImageUrl() { return imageUrl; }
        public double getSimilarityScore() { return similarityScore; }
        public List<String> getMatchReasons() { return matchReasons; }
        public String getRiskLevel() { return riskLevel; }

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("name", name);
            m.put("brand", brand);
            m.put("category", category);
            m.put("subcategory", subcategory);
            m.put("packagingType", packagingType);
            m.put("description", description);
            m.put("unitPrice", unitPrice);
            m.put("remainingQuantity", remainingQuantity);
            m.put("imageUrl", imageUrl);
            m.put("similarityScore", similarityScore);
            m.put("matchReasons", matchReasons);
            m.put("riskLevel", riskLevel);
            return m;
        }
    }

    /**
     * Compute similarity between input fields and catalog products (optionally scoped by tenantId).
     */
    public List<SimilarityMatch> checkDuplicates(
            String name,
            String brand,
            String category,
            String subcategory,
            String packagingType,
            String description) {
        return checkDuplicates(name, brand, category, subcategory, packagingType, description, null);
    }

    public List<SimilarityMatch> checkDuplicates(
            String name,
            String brand,
            String category,
            String subcategory,
            String packagingType,
            String description,
            Long tenantId) {

        if (name == null || name.trim().isBlank()) {
            return Collections.emptyList();
        }

        String targetName = normalize(name);
        String targetBrand = normalize(brand);
        String targetCategory = normalize(category);
        String targetSubcat = normalize(subcategory);
        String targetPackaging = normalize(packagingType);
        String targetDesc = normalize(description);

        List<Product> allProducts = (tenantId != null)
                ? productRepository.findByTenantId(tenantId)
                : productRepository.findAll();
        List<SimilarityMatch> matches = new ArrayList<>();

        for (Product existing : allProducts) {
            double score = 0.0;
            List<String> reasons = new ArrayList<>();

            String exName = normalize(existing.getName());
            String exBrand = normalize(existing.getBrand());
            String exCategory = normalize(existing.getCategory());
            String exSubcat = normalize(existing.getSubcategory());
            String exPackaging = normalize(existing.getPackagingType());
            String exDesc = normalize(existing.getDescription());

            // 1. Name Match (Weighted up to 60 points)
            if (targetName.equals(exName)) {
                score += 60.0;
                reasons.add("Exact name match");
            } else {
                double tokenSimilarity = jaccardTokenSimilarity(targetName, exName);
                double levSimilarity = 1.0 - ((double) levenshteinDistance(targetName, exName) / Math.max(targetName.length(), exName.length()));
                double combinedNameScore = Math.max(tokenSimilarity, levSimilarity);

                if (combinedNameScore > 0.45) {
                    double pts = combinedNameScore * 55.0;
                    score += pts;
                    reasons.add(String.format("Similar product name (%d%% lexical similarity)", (int)(combinedNameScore * 100)));
                } else if (targetName.contains(exName) || exName.contains(targetName)) {
                    score += 35.0;
                    reasons.add("Name contains overlapping product keywords");
                }
            }

            // 2. Brand Match (Weighted up to 15 points)
            if (!targetBrand.isEmpty() && !exBrand.isEmpty()) {
                if (targetBrand.equals(exBrand)) {
                    score += 15.0;
                    reasons.add("Identical brand: " + existing.getBrand());
                } else if (targetBrand.contains(exBrand) || exBrand.contains(targetBrand)) {
                    score += 8.0;
                    reasons.add("Brand variance match: " + existing.getBrand());
                }
            }

            // 3. Packaging Type / Size Match (Weighted up to 15 points)
            if (!targetPackaging.isEmpty() && !exPackaging.isEmpty()) {
                if (targetPackaging.equals(exPackaging)) {
                    score += 15.0;
                    reasons.add("Matching packaging & size: " + existing.getPackagingType());
                } else {
                    double packSim = jaccardTokenSimilarity(targetPackaging, exPackaging);
                    if (packSim >= 0.5) {
                        score += 8.0;
                        reasons.add("Comparable packaging style");
                    }
                }
            }

            // 4. Category & Subcategory Match (Weighted up to 5 points)
            if (!targetCategory.isEmpty() && targetCategory.equals(exCategory)) {
                score += 3.0;
                if (!targetSubcat.isEmpty() && targetSubcat.equals(exSubcat)) {
                    score += 2.0;
                }
            }

            // 5. Description Overlap (Weighted up to 5 points)
            if (!targetDesc.isEmpty() && !exDesc.isEmpty()) {
                double descSim = jaccardTokenSimilarity(targetDesc, exDesc);
                if (descSim >= 0.4) {
                    score += descSim * 5.0;
                    reasons.add("High description content overlap");
                }
            }

            // Cap at 100
            score = Math.min(100.0, score);

            // Filter threshold: only report meaningful duplicates/similarities (>= 40% match)
            if (score >= 40.0) {
                matches.add(new SimilarityMatch(existing, score, reasons));
            }
        }

        // Sort descending by highest similarity score
        matches.sort((a, b) -> Double.compare(b.getSimilarityScore(), a.getSimilarityScore()));
        return matches;
    }

    private String normalize(String s) {
        if (s == null) return "";
        return s.trim().toLowerCase().replaceAll("[^a-z0-9\\s]", " ").replaceAll("\\s+", " ").trim();
    }

    private double jaccardTokenSimilarity(String s1, String s2) {
        if (s1.isEmpty() || s2.isEmpty()) return 0.0;
        Set<String> set1 = new HashSet<>(Arrays.asList(s1.split(" ")));
        Set<String> set2 = new HashSet<>(Arrays.asList(s2.split(" ")));
        set1.remove("");
        set2.remove("");
        if (set1.isEmpty() || set2.isEmpty()) return 0.0;

        Set<String> intersection = new HashSet<>(set1);
        intersection.retainAll(set2);

        Set<String> union = new HashSet<>(set1);
        union.addAll(set2);

        return (double) intersection.size() / union.size();
    }

    private int levenshteinDistance(String a, String b) {
        int[] costs = new int[b.length() + 1];
        for (int j = 0; j < costs.length; j++) costs[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            costs[0] = i;
            int nw = i - 1;
            for (int j = 1; j <= b.length(); j++) {
                int cj = Math.min(1 + Math.min(costs[j], costs[j - 1]),
                        a.charAt(i - 1) == b.charAt(j - 1) ? nw : nw + 1);
                nw = costs[j];
                costs[j] = cj;
            }
        }
        return costs[b.length()];
    }
}
