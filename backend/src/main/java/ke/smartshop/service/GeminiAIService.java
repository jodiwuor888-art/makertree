package ke.smartshop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import okhttp3.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * GeminiAIService — backend-only proxy for Gemini API calls.
 * API key NEVER leaves the server. Frontend calls /api/ai/* endpoints only.
 */
@Service
public class GeminiAIService {

    private static final Logger log = LoggerFactory.getLogger(GeminiAIService.class);

    @Value("${app.ai.gemini.api-key:}")
    private String apiKey;

    @Value("${app.ai.gemini.base-url}")
    private String baseUrl;

    @Value("${app.ai.gemini.text-model}")
    private String textModel;

    @Value("${app.ai.gemini.image-model}")
    private String imageModel;

    @Value("${app.ai.enabled:false}")
    private boolean aiEnabled;

    private final OkHttpClient httpClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build();

    private final ObjectMapper objectMapper = new ObjectMapper();

    // =========================================================================
    // PRODUCT ANALYSIS
    // =========================================================================

    /**
     * Analyze a product name and return category, description, and product type.
     * Returns null if AI is disabled or API key not set.
     */
    public Map<String, Object> analyzeProduct(String productName) {
        if (!aiEnabled || apiKey == null || apiKey.isBlank()) {
            log.warn("AI is disabled or GEMINI_API_KEY not set. Returning null for product analysis.");
            return null;
        }

        String prompt = buildAnalysisPrompt(productName);

        try {
            String url = baseUrl + "/models/" + textModel + ":generateContent?key=" + apiKey;

            String requestBody = objectMapper.writeValueAsString(Map.of(
                "contents", List.of(Map.of(
                    "parts", List.of(Map.of("text", prompt))
                )),
                "generationConfig", Map.of(
                    "temperature", 0.3,
                    "maxOutputTokens", 512,
                    "responseMimeType", "application/json"
                )
            ));

            Request request = new Request.Builder()
                    .url(url)
                    .post(RequestBody.create(requestBody, MediaType.parse("application/json")))
                    .build();

            try (Response response = httpClient.newCall(request).execute()) {
                if (!response.isSuccessful()) {
                    log.error("Gemini API error: {}", response.code());
                    return null;
                }
                String body = response.body().string();
                return parseAnalysisResponse(body);
            }
        } catch (Exception e) {
            log.error("Error calling Gemini API for product analysis: {}", e.getMessage());
            return null;
        }
    }

    private String buildAnalysisPrompt(String productName) {
        return """
            You are an advanced retail product intelligence and POS automation engine for Kenyan retail stores, dukas, and supermarkets.
            
            Perform a comprehensive analysis of the following product name and return a strictly valid JSON object with these detailed fields:
            - suggestedCategory: one of ["Food & Groceries", "Household", "Beverages", "Personal Care", "Dairy & Eggs", "Stationery", "Electronics", "General"]
            - subcategory: specific subcategory label (e.g. "Cooking Essentials", "Bathing & Hygiene", "Laundry & Fabric Care", "Beverages & Drinks", "Flour & Grains", "Confectionery")
            - productType: specific type (e.g. "Edible Cooking Oil", "Bar Soap", "Maize Flour", "Wheat Flour", "Carbonated Soft Drink", "UHT Milk")
            - brand: brand name (e.g. "Dola", "Geisha", "Brookside", "Coca-Cola", "Menengai", "Colgate", "Ketepa", "Royco", "Pembe", "Sunlight") or null if unbranded
            - packagingType: typical retail packaging in Kenya (e.g. "Bottle / 1L", "Packet / 2kg", "Bar / 200g", "Pouch / 500ml", "Tin / 400g", "Piece")
            - description: professional 2-sentence English product description
            - descriptionSwahili: accurate Swahili description for Kenyan local customers and receipt display (e.g. "Mafuta safi ya kupikia kwa matumizi ya nyumbani.")
            - swahiliName: Swahili or Sheng colloquial name commonly used in Kenyan shops (e.g. "Sabuni ya Geisha", "Unga wa Ugali", "Mafuta ya Kupikia")
            - estimatedWholesalePriceKSh: realistic wholesale / buying cost estimate in Kenyan Shillings (number, e.g. 175)
            - suggestedRetailPriceKSh: realistic suggested retail selling price in Kenyan Shillings (number, e.g. 210)
            - recommendedMarginPercent: realistic gross profit margin percentage (number between 10 and 35, e.g. 20)
            - estimatedShelfLifeDays: estimated shelf-life in days (integer, e.g. 365 for oil, 14 for fresh dairy, 730 for bar soap, 180 for biscuits)
            - storageCondition: proper storage guidance (e.g. "Hifadhi mahali pakavu na baridi pasipo jua / Store in cool dry place away from direct sunlight", "Keep refrigerated at 2°C - 4°C")
            - inventoryVelocity: one of ["FAST_MOVING", "MEDIUM_MOVING", "SLOW_MOVING"]
            - recommendedMinStock: recommended minimum stock alert threshold (number, e.g. 10 for fast staples, 5 for standard, 2 for specialty)
            - suggestedBarcode: 12-digit standard SKU/EAN formatted string (e.g. "616110" + 6 unique digits)
            - pinterestSearchQuery: optimal search query to find product packaging photos on Pinterest (e.g. "Dola cooking oil 1L bottle packaging")
            
            Product name: "%s"
            
            Return ONLY valid JSON, no markdown explanation.
            """.formatted(productName);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parseAnalysisResponse(String responseBody) {
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            String text = root
                .path("candidates").get(0)
                .path("content")
                .path("parts").get(0)
                .path("text").asText();

            // Strip markdown code fences if present
            text = text.replaceAll("^```json\\s*", "").replaceAll("\\s*```$", "").trim();
            return objectMapper.readValue(text, Map.class);
        } catch (Exception e) {
            log.error("Failed to parse Gemini analysis response: {}", e.getMessage());
            return null;
        }
    }

    // =========================================================================
    // IMAGE GENERATION
    // =========================================================================

    /**
     * Generate a product image using Gemini Imagen API.
     * Returns base64-encoded PNG image string, or null if unavailable.
     */
    public String generateProductImage(String productName, String description, String style) {
        if (!aiEnabled || apiKey == null || apiKey.isBlank()) {
            log.warn("AI is disabled or GEMINI_API_KEY not set. Cannot generate image.");
            return null;
        }

        String imagePrompt = buildImagePrompt(productName, description, style);

        try {
            String url = baseUrl + "/models/" + imageModel + ":predict?key=" + apiKey;

            String requestBody = objectMapper.writeValueAsString(Map.of(
                "instances", List.of(Map.of("prompt", imagePrompt)),
                "parameters", Map.of(
                    "sampleCount", 1,
                    "aspectRatio", "1:1",
                    "safetyFilterLevel", "block_some",
                    "personGeneration", "dont_allow"
                )
            ));

            Request request = new Request.Builder()
                    .url(url)
                    .post(RequestBody.create(requestBody, MediaType.parse("application/json")))
                    .build();

            try (Response response = httpClient.newCall(request).execute()) {
                if (!response.isSuccessful()) {
                    log.error("Gemini Imagen API error: {} — {}", response.code(), response.message());
                    return null;
                }

                String body = response.body().string();
                return parseImageResponse(body);
            }
        } catch (Exception e) {
            log.error("Error calling Gemini Imagen API: {}", e.getMessage());
            return null;
        }
    }

    private String buildImagePrompt(String productName, String description, String style) {
        return String.format(
            "Professional product photo of %s. %s. %s. " +
            "Clean white background, studio lighting, high quality, " +
            "retail catalog style, no people, no text, no logos, no brand marks.",
            productName,
            (description != null && !description.isBlank()) ? description : "",
            (style != null && !style.isBlank()) ? style : "product illustration"
        );
    }

    private String parseImageResponse(String responseBody) {
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            String base64 = root
                .path("predictions").get(0)
                .path("bytesBase64Encoded").asText();

            if (base64 == null || base64.isBlank()) return null;
            return "data:image/png;base64," + base64;
        } catch (Exception e) {
            log.error("Failed to parse Gemini image response: {}", e.getMessage());
            return null;
        }
    }

    public boolean isAiEnabled() {
        return aiEnabled && apiKey != null && !apiKey.isBlank();
    }
}
