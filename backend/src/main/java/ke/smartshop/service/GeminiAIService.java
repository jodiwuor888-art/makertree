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
     * Analyze a product name and return category, subcategory, descriptions (EN+SW), and product metadata.
     * Accepts optional language normalization hints from ProductLanguageNormalizerService.
     * Returns null if AI is disabled or API key not set.
     */
    public Map<String, Object> analyzeProduct(String productName) {
        return analyzeProduct(productName, null, "English", null);
    }

    public Map<String, Object> analyzeProduct(String productName, String normalizedName,
                                               String detectedLanguage, String swahiliNameHint) {
        if (!aiEnabled || apiKey == null || apiKey.isBlank()) {
            log.warn("AI is disabled or GEMINI_API_KEY not set. Returning null for product analysis.");
            return null;
        }

        String prompt = buildAnalysisPrompt(productName, normalizedName, detectedLanguage, swahiliNameHint);

        try {
            String url = baseUrl + "/models/" + textModel + ":generateContent?key=" + apiKey;

            String requestBody = objectMapper.writeValueAsString(Map.of(
                "contents", List.of(Map.of(
                    "parts", List.of(Map.of("text", prompt))
                )),
                "generationConfig", Map.of(
                    "temperature", 0.2,
                    "maxOutputTokens", 900,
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

    private String buildAnalysisPrompt(String productName, String normalizedName,
                                       String detectedLanguage, String swahiliNameHint) {
        String productRef = (normalizedName != null && !normalizedName.isBlank()
                && !normalizedName.equalsIgnoreCase(productName))
                ? normalizedName + " (original input: " + productName + ")"
                : productName;

        return """
            You are an expert Kenyan retail product intelligence engine for dukas, kiosks, supermarkets, and wholesale shops in Kenya.
            
            TASK: Analyze the product below and return a comprehensive JSON object.
            The product name may be in English, Swahili, Sheng, or a mix — handle all languages correctly.
            Detected input language: %s
            Swahili name hint (if available): %s
            
            Return a valid JSON with EXACTLY these fields:
            
            {
              "suggestedCategory": one of exactly:
                "Food & Groceries" | "Beverages" | "Dairy & Eggs" | "Personal Care & Beauty" |
                "Household & Cleaning" | "Baby & Infant" | "Stationery & Office" |
                "Electronics & Appliances" | "Medicines & Healthcare" | "Fresh Produce & Vegetables" |
                "Meat, Fish & Poultry" | "Cereals & Pulses" | "Baked Goods & Confectionery" | "General",
            
              "subcategory": precise subcategory string, e.g.:
                "Cooking Oil & Fats" | "Wheat & Maize Flour" | "Rice & Pasta" | "Sugar & Salt" |
                "Tea & Coffee" | "Soft Drinks & Water" | "Juices & Energy Drinks" |
                "Fresh Milk & UHT" | "Yoghurt & Fermented Milk" | "Eggs" |
                "Bar Soap & Body Wash" | "Laundry Detergent & Fabric Care" | "Hair Care" |
                "Toothpaste & Oral Care" | "Deodorant & Perfume" | "Skin Lotion & Cream" |
                "Toilet Paper & Tissues" | "Household Cleaning" | "Kitchen Utensils" |
                "Baby Diapers & Wipes" | "Baby Formula & Food" | "Exercise Books & Pens" |
                "Batteries & Lighting" | "Pain Relief & First Aid" | "Fresh Vegetables" |
                "Fresh Fruits" | "Beef & Goat Meat" | "Poultry & Chicken" | "Fresh Fish & Dagaa" |
                "Beans, Lentils & Peas" | "Bread & Chapati" | "Biscuits & Snacks" |
                "Confectionery & Sweets" | "Spices & Condiments" | "General Merchandise",
            
              "productType": specific type, e.g. "Edible Sunflower Cooking Oil" | "Maize Meal Flour" | "UHT Whole Milk" | "Laundry Bar Soap",
              "brand": known Kenyan brand name or null (e.g. "Dola" "Pembe" "Brookside" "Ketepa" "Bidco" "Menengai" "Geisha" "Colgate" "Royco" "Sunlight" "Omo" "Ariel" "Jik" "Dettol" "Vicks" "Panadol" "Coca-Cola" "Pepsi" "Fanta" "Sprite" "Tangawizi" "Stoney"),
              "packagingType": "Bottle / 1L" | "Packet / 2kg" | "Bar / 200g" | "Pouch / 500ml" | "Tin / 400g" | "Piece" | "Pack / 10 pieces" etc.,
            
              "description": "2-sentence professional English product description for retail catalogue. Must mention key features, usage, and typical Kenyan consumer benefit.",
            
              "descriptionSwahili": "Maelezo mafupi ya bidhaa kwa Kiswahili kwa wateja wa madukani Kenya. Lazima iwe sahihi na ya asili — sio tafsiri ya maneno.",
            
              "swahiliName": "Jina la Kiswahili au Sheng kama linavyotumika madukani Kenya, e.g. 'Unga wa Ugali', 'Sabuni ya Nguo', 'Mafuta ya Kupikia', 'Chai ya Rangi'",
            
              "altSwahiliNames": ["array of 1-3 alternative Swahili / Sheng / regional names the product is known by in Kenya"],
            
              "keywordsEnglish": ["array of 5-8 English search keywords for this product, lowercase"],
              "keywordsSwahili": ["array of 3-5 Swahili search keywords for this product"],
            
              "estimatedWholesalePriceKSh": realistic KSh wholesale/buying price (number),
              "suggestedRetailPriceKSh": realistic KSh retail selling price (number),
              "recommendedMarginPercent": gross profit margin %% (number 10-40),
            
              "estimatedShelfLifeDays": shelf life integer (e.g. 365 oil, 14 fresh milk, 730 soap, 180 biscuits, 7 bread),
              "storageCondition": "bilingual storage instruction e.g. 'Hifadhi mahali pakavu na baridi / Store in cool dry place away from sunlight'",
            
              "inventoryVelocity": "FAST_MOVING" | "MEDIUM_MOVING" | "SLOW_MOVING",
              "recommendedMinStock": integer (10 for staples, 5 standard, 2 specialty),
            
              "suggestedBarcode": "12-digit EAN-like string starting with 616 (Kenya country prefix)",
              "pinterestSearchQuery": "best search query to find product packaging photo on Pinterest"
            }
            
            IMPORTANT RULES:
            1. If the name is in Swahili or Sheng, correctly identify the product — do NOT guess incorrectly.
            2. Use REAL Kenyan market prices (KSh) — not global prices.
            3. All Swahili text must be grammatically correct Swahili, not machine-translated English.
            4. For "suggestedCategory" and "subcategory" use ONLY the values listed above.
            5. Return ONLY the JSON object — no markdown, no explanation, no extra text.
            
            Product to analyze: "%s"
            """.formatted(detectedLanguage, swahiliNameHint != null ? swahiliNameHint : "none", productRef);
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
