package ke.smartshop.controller;

import ke.smartshop.repository.ProductRepository;
import ke.smartshop.service.BusinessAssistantService;
import ke.smartshop.service.ExternalProductImageService;
import ke.smartshop.service.GeminiAIService;
import ke.smartshop.service.ProductLanguageNormalizerService;
import ke.smartshop.service.ProductSimilarityService;
import ke.smartshop.service.TenantResolverService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/ai")
public class AIController {

    private final GeminiAIService geminiService;
    private final ExternalProductImageService externalImageService;
    private final ProductRepository productRepository;
    private final ProductSimilarityService similarityService;
    private final BusinessAssistantService businessAssistantService;
    private final ProductLanguageNormalizerService languageNormalizer;
    private final TenantResolverService tenantResolver;

    public AIController(GeminiAIService geminiService,
                        ExternalProductImageService externalImageService,
                        ProductRepository productRepository,
                        ProductSimilarityService similarityService,
                        BusinessAssistantService businessAssistantService,
                        ProductLanguageNormalizerService languageNormalizer,
                        TenantResolverService tenantResolver) {
        this.geminiService = geminiService;
        this.externalImageService = externalImageService;
        this.productRepository = productRepository;
        this.similarityService = similarityService;
        this.businessAssistantService = businessAssistantService;
        this.languageNormalizer = languageNormalizer;
        this.tenantResolver = tenantResolver;
    }

    // =========================================================================
    // POST /api/ai/ask-assistant (Authorized Admin AI Business Intelligence)
    // =========================================================================
    @PostMapping("/ask-assistant")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'JUNIOR_ADMIN')")
    public ResponseEntity<Map<String, Object>> askAssistant(
            @RequestBody Map<String, String> body,
            Authentication auth) {
        String question = body.get("question");
        if (question == null || question.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Question is required"));
        }

        String adminUser = (auth != null && auth.getName() != null) ? auth.getName() : "ADMIN";
        Long tenantId = tenantResolver.resolveTenantId(auth);
        boolean isSuper = tenantResolver.isSuperAdmin(auth);
        Map<String, Object> response = businessAssistantService.askAssistant(question.trim(), adminUser, tenantId, isSuper);
        return ResponseEntity.ok(response);
    }

    // =========================================================================
    // POST /api/ai/check-similarity (Tenant-Scoped Product Duplicate Detection)
    // =========================================================================
    @PostMapping("/check-similarity")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') or hasAuthority('PERM_REGISTER_PRODUCTS')")
    public ResponseEntity<Map<String, Object>> checkSimilarity(@RequestBody Map<String, String> body, Authentication auth) {
        String name = body.get("name");
        String brand = body.get("brand");
        String category = body.get("category");
        String subcategory = body.get("subcategory");
        String packagingType = body.get("packagingType");
        String description = body.get("description");

        if (name == null || name.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Product name is required for similarity detection"));
        }

        Long tenantId = tenantResolver.isSuperAdmin(auth) ? null : tenantResolver.resolveTenantId(auth);
        List<ProductSimilarityService.SimilarityMatch> matches = similarityService.checkDuplicates(
                name, brand, category, subcategory, packagingType, description, tenantId
        );

        boolean isDuplicate = matches.stream().anyMatch(m -> m.getSimilarityScore() >= 80.0);
        boolean hasWarning = !matches.isEmpty();

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("queryName", name);
        response.put("isDuplicate", isDuplicate);
        response.put("hasSimilarityWarning", hasWarning);
        response.put("totalMatches", matches.size());
        response.put("highestScore", matches.isEmpty() ? 0.0 : matches.get(0).getSimilarityScore());
        response.put("matches", matches.stream().map(ProductSimilarityService.SimilarityMatch::toMap).collect(Collectors.toList()));

        return ResponseEntity.ok(response);
    }

    // =========================================================================
    // POST /api/ai/detect-product (Comprehensive Auto-Detection Pipeline)
    // =========================================================================
    @PostMapping("/detect-product")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN') or hasAuthority('PERM_REGISTER_PRODUCTS')")
    public ResponseEntity<Map<String, Object>> detectProduct(@RequestBody Map<String, String> body, Authentication auth) {
        String productName = body.get("productName");

        if (productName == null || productName.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "productName is required"));
        }

        String rawName = productName.trim();
        Long tenantId = tenantResolver.isSuperAdmin(auth) ? null : tenantResolver.resolveTenantId(auth);

        // 1. Language Normalization & Swahili/English/Sheng Recognition
        ProductLanguageNormalizerService.NormalizationResult norm = languageNormalizer.normalize(rawName);

        // 2. Check for duplicates in tenant's DB with similarity scoring (checking both original & normalized)
        List<ProductSimilarityService.SimilarityMatch> simMatches = similarityService.checkDuplicates(
                rawName, null, null, null, null, null, tenantId
        );
        // If Swahili, also check if English equivalent already exists in DB
        if (!norm.normalizedName.equalsIgnoreCase(rawName)) {
            List<ProductSimilarityService.SimilarityMatch> normMatches = similarityService.checkDuplicates(
                    norm.normalizedName, null, null, null, null, null, tenantId
            );
            Set<Long> existingIds = new HashSet<>();
            for (ProductSimilarityService.SimilarityMatch match : simMatches) {
                existingIds.add(match.getId());
            }
            for (ProductSimilarityService.SimilarityMatch nm : normMatches) {
                if (!existingIds.contains(nm.getId())) {
                    simMatches.add(nm);
                }
            }
        }

        List<Map<String, Object>> duplicateList = simMatches.stream()
                .sorted((a, b) -> Double.compare(b.getSimilarityScore(), a.getSimilarityScore()))
                .limit(5)
                .map(ProductSimilarityService.SimilarityMatch::toMap)
                .collect(Collectors.toList());

        // 3. AI Product Analysis (category, subcategory, brand, packagingType, bilingual descriptions)
        Map<String, Object> aiResult = geminiService.analyzeProduct(
                rawName, norm.normalizedName, norm.languageLabel, norm.swahiliName
        );

        Map<String, Object> response = new HashMap<>();
        String brand = null;
        String category = "General";

        if (aiResult != null && !aiResult.isEmpty()) {
            response.putAll(aiResult);
            brand = (String) aiResult.get("brand");
            category = (String) aiResult.getOrDefault("suggestedCategory", "General");
        } else {
            // High-precision offline fallback heuristic engine
            Map<String, Object> offlineInference = languageNormalizer.inferProductDetails(rawName);
            response.putAll(offlineInference);
            brand = (String) offlineInference.get("brand");
            category = (String) offlineInference.getOrDefault("suggestedCategory", "General");
        }

        // Language metadata
        response.put("detectedLanguage", norm.languageLabel);
        response.put("normalizedEnglishName", norm.normalizedName);
        if (!response.containsKey("swahiliName") || response.get("swahiliName") == null) {
            response.put("swahiliName", norm.swahiliName);
        }

        response.put("isDuplicate", !duplicateList.isEmpty());
        response.put("duplicateProducts", duplicateList);
        response.put("aiAvailable", geminiService.isAiEnabled());

        // 4. Search trusted external sources for genuine product packaging photo
        Map<String, Object> imgResult = externalImageService.searchGenuineImage(rawName, brand, category);
        if (imgResult != null && Boolean.TRUE.equals(imgResult.get("found"))) {
            response.put("imageFound", true);
            response.put("imageUrl", imgResult.get("imageUrl"));
            response.put("imageSource", imgResult.get("source"));
            response.put("imageType", imgResult.get("sourceType")); // 'RETRIEVED'
            response.put("imageSourceName", imgResult.get("sourceName"));
            response.put("imageSourceUrl", imgResult.get("sourceUrl"));
            response.put("fallbackToAi", false);
        } else {
            response.put("imageFound", false);
            response.put("fallbackToAi", true);
            response.put("imageMessage", "No genuine external image found. AI illustration available as fallback.");
        }

        return ResponseEntity.ok(response);
    }

    // =========================================================================
    // POST /api/ai/normalize (Language Detection & Translation Endpoint)
    // =========================================================================
    @PostMapping("/normalize")
    public ResponseEntity<Map<String, Object>> normalizeProduct(@RequestBody Map<String, String> body) {
        String name = body.get("name");
        if (name == null || name.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "name is required"));
        }
        ProductLanguageNormalizerService.NormalizationResult res = languageNormalizer.normalize(name.trim());
        return ResponseEntity.ok(res.toMap());
    }

    // =========================================================================
    // GET /api/ai/suggest-search (Bilingual Search Suggestions)
    // =========================================================================
    @GetMapping("/suggest-search")
    public ResponseEntity<Map<String, Object>> suggestSearch(@RequestParam(required = false, defaultValue = "") String q) {
        Set<String> keywords = languageNormalizer.getSearchKeywords(q);
        return ResponseEntity.ok(Map.of(
                "query", q,
                "keywords", keywords
        ));
    }

    // =========================================================================
    // POST /api/ai/pinterest-search (Direct Pinterest Image Search)
    // =========================================================================
    @PostMapping("/pinterest-search")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> pinterestSearch(@RequestBody Map<String, String> body) {
        String query = body.get("query");
        if (query == null || query.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "query is required for Pinterest search"));
        }

        Map<String, Object> result = externalImageService.searchPinterest(query.trim());
        if (result != null && Boolean.TRUE.equals(result.get("found"))) {
            return ResponseEntity.ok(result);
        }

        return ResponseEntity.ok(Map.of(
            "found", false,
            "message", "No matching product images found on Pinterest for: " + query
        ));
    }

    // =========================================================================
    // POST /api/ai/pinterest-pin (Resolve & Cache a Pinterest Pin URL)
    // =========================================================================
    @PostMapping("/pinterest-pin")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> resolvePinterestPin(@RequestBody Map<String, String> body) {
        String pinUrl = body.get("pinUrl");
        if (pinUrl == null || pinUrl.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "pinUrl is required"));
        }

        Map<String, Object> result = externalImageService.fetchPinterestPin(pinUrl.trim());
        return ResponseEntity.ok(result);
    }

    // =========================================================================
    // POST /api/ai/search-image (External Product Image Lookup)
    // =========================================================================
    @PostMapping("/search-image")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> searchImage(@RequestBody Map<String, String> body) {
        String query = body.get("query");
        String brand = body.get("brand");
        String category = body.get("category");

        if (query == null || query.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "query is required"));
        }

        Map<String, Object> result = externalImageService.searchGenuineImage(query.trim(), brand, category);
        return ResponseEntity.ok(result);
    }

    // =========================================================================
    // POST /api/ai/analyze-product
    // =========================================================================
    @PostMapping("/analyze-product")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> analyzeProduct(@RequestBody Map<String, String> body) {
        return detectProduct(body);
    }

    // =========================================================================
    // POST /api/ai/generate-image
    // =========================================================================
    @PostMapping("/generate-image")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> generateImage(@RequestBody Map<String, String> body) {
        String productName = body.get("productName");
        String description = body.getOrDefault("description", "");
        String style = body.getOrDefault("style", "professional product illustration");

        if (productName == null || productName.isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "productName is required"));
        }

        if (!geminiService.isAiEnabled()) {
            return ResponseEntity.status(503).body(Map.of(
                "error", "AI image generation is not configured. Set GEMINI_API_KEY and AI_ENABLED=true in backend environment.",
                "aiAvailable", false
            ));
        }

        String imageBase64 = geminiService.generateProductImage(productName, description, style);

        if (imageBase64 == null) {
            return ResponseEntity.status(503).body(Map.of(
                "error", "Image generation failed. Please try again or upload a photo manually.",
                "aiAvailable", true
            ));
        }

        return ResponseEntity.ok(Map.of(
            "imageBase64", imageBase64,
            "imageUrl", "",   // base64 inline; no separate URL
            "source", "AI_GENERATED",
            "disclaimer", "This is an AI-generated illustration and may not represent the exact product.",
            "aiAvailable", true
        ));
    }

    // =========================================================================
    // GET /api/ai/status
    // =========================================================================
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> aiStatus() {
        return ResponseEntity.ok(Map.of(
            "aiEnabled", geminiService.isAiEnabled(),
            "features", Map.of(
                "productAnalysis", geminiService.isAiEnabled(),
                "imageGeneration", geminiService.isAiEnabled()
            )
        ));
    }
}
