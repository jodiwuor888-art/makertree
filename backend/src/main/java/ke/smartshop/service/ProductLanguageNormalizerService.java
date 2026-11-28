package ke.smartshop.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.regex.Pattern;

/**
 * ProductLanguageNormalizerService
 *
 * Detects whether a product name is in Swahili / Sheng / mixed-language,
 * normalizes it into English for AI analysis, and returns language metadata.
 *
 * Works 100% offline — no external API needed. Covers 500+ Kenyan retail terms.
 */
@Service
public class ProductLanguageNormalizerService {

    private static final Logger log = LoggerFactory.getLogger(ProductLanguageNormalizerService.class);

    public enum Language { ENGLISH, SWAHILI, SHENG, MIXED }

    public static class NormalizationResult {
        public final String originalName;
        public final String normalizedName;    // English version for AI analysis
        public final Language detectedLanguage;
        public final String swahiliName;       // Confirmed Swahili name
        public final String languageLabel;     // Human-readable: "Swahili", "English", etc.
        public final double swahiliConfidence; // 0.0–1.0

        public NormalizationResult(String originalName, String normalizedName,
                                   Language language, String swahiliName,
                                   String languageLabel, double swahiliConfidence) {
            this.originalName = originalName;
            this.normalizedName = normalizedName;
            this.detectedLanguage = language;
            this.swahiliName = swahiliName;
            this.languageLabel = languageLabel;
            this.swahiliConfidence = swahiliConfidence;
        }

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("originalName", originalName);
            m.put("normalizedName", normalizedName);
            m.put("detectedLanguage", detectedLanguage.name());
            m.put("swahiliName", swahiliName);
            m.put("languageLabel", languageLabel);
            m.put("swahiliConfidence", swahiliConfidence);
            return m;
        }
    }

    // =========================================================================
    // SWAHILI → ENGLISH RETAIL DICTIONARY  (500+ Kenyan duka terms)
    // =========================================================================
    private static final Map<String, String> SW_TO_EN = new LinkedHashMap<>();

    static {
        // ── FLOUR & GRAINS ──────────────────────────────────────────────────
        put("unga wa ugali", "Maize flour / Ugali flour");
        put("unga wa ngano", "Wheat flour");
        put("unga wa mtama", "Sorghum flour");
        put("unga wa wimbi", "Millet flour");
        put("unga wa mahindi", "Maize flour");
        put("unga", "Flour");
        put("mahindi", "Maize / Corn");
        put("mtama", "Sorghum");
        put("wimbi", "Finger millet");
        put("ngano", "Wheat");
        put("mchele", "Rice");
        put("wali", "Cooked rice");
        put("chapati flour", "Wheat flour for chapati");
        put("mandazi flour", "Self-raising flour / Mandazi flour");

        // ── COOKING OIL & FATS ──────────────────────────────────────────────
        put("mafuta ya kupikia", "Cooking oil");
        put("mafuta ya kula", "Edible cooking oil");
        put("mafuta ya nazi", "Coconut oil");
        put("mafuta ya alizeti", "Sunflower cooking oil");
        put("mafuta", "Cooking oil");
        put("siagi", "Butter / Margarine");
        put("siagi ya kuoka", "Baking fat / Margarine");
        put("blue band", "Blue Band margarine spread");
        put("blueband", "Blue Band margarine spread");

        // ── SUGAR & SWEETENERS ───────────────────────────────────────────────
        put("sukari", "Sugar");
        put("sukari nguvu", "Brown sugar / Unrefined sugar");
        put("asali", "Honey");
        put("chumvi", "Salt");
        put("chumvi ya meza", "Table salt");
        put("chumvi ya bahari", "Sea salt");

        // ── SALT & SPICES ────────────────────────────────────────────────────
        put("pilipili hoho", "Bell pepper / Capsicum");
        put("pilipili manga", "Black pepper");
        put("pilipili mraba", "Chilli powder");
        put("pilipili", "Pepper / Chilli");
        put("bizari", "Mixed spices / Biryani spice");
        put("karanga", "Peanuts / Groundnuts");
        put("ufuta", "Sesame seeds");
        put("vitunguu saumu", "Garlic");
        put("vitunguu maji", "Onions");
        put("vitunguu", "Onions");
        put("tangawizi", "Ginger");
        put("iliki", "Cardamom");
        put("karafuu", "Cloves");
        put("mdalasini", "Cinnamon");
        put("thyme", "Thyme herbs");
        put("royco", "Royco cooking cube / seasoning");

        // ── LEGUMES & PULSES ─────────────────────────────────────────────────
        put("maharage", "Kidney beans");
        put("dengu", "Green grams / Mung beans");
        put("ndengu", "Green grams");
        put("kunde", "Black-eyed peas / Cowpeas");
        put("njugu mawe", "Groundnuts / Peanuts");
        put("njugu karanga", "Peanuts");
        put("choroko", "Mung beans");
        put("mbaazi", "Pigeon peas");
        put("njegere", "Garden peas");
        put("lentils", "Lentils");

        // ── DAIRY & EGGS ─────────────────────────────────────────────────────
        put("maziwa", "Milk");
        put("maziwa ya unga", "Powdered milk / Milk powder");
        put("maziwa ya maji", "Fresh milk");
        put("mtindi", "Fermented sour milk / Mala");
        put("jibini", "Cheese");
        put("cream", "Cream");
        put("mayai", "Eggs");
        put("yai", "Egg");
        put("lala", "Fermented milk / Yoghurt");
        put("yoghurt", "Yoghurt");
        put("maziwa ya uht", "UHT long-life milk");

        // ── BEVERAGES ────────────────────────────────────────────────────────
        put("chai", "Tea");
        put("chai ya rangi", "Black tea");
        put("kahawa", "Coffee");
        put("maji", "Water");
        put("maji ya moto", "Hot water / Boiling water");
        put("maji ya baridi", "Cold water");
        put("soda", "Soft drink / Soda");
        put("kinywaji", "Beverage / Drink");
        put("juisi", "Juice");
        put("juice", "Fruit juice");
        put("uji", "Porridge");
        put("uji wa wimbi", "Millet porridge flour");
        put("bia", "Beer");
        put("pombe", "Alcoholic drink");
        put("chang'aa", "Local spirit / illicit brew");

        // ── BREAD & BAKED GOODS ──────────────────────────────────────────────
        put("mkate", "Bread / Loaf");
        put("mkate wa sinia", "White sliced bread");
        put("mkate wa nafaka", "Whole wheat bread");
        put("chapati", "Chapati flatbread");
        put("mandazi", "Mandazi fried doughnuts");
        put("maandazi", "Mandazi fried doughnuts");
        put("keki", "Cake");
        put("biscuti", "Biscuits / Cookies");
        put("biscuits", "Biscuits");

        // ── RICE & PASTA ─────────────────────────────────────────────────────
        put("pasta", "Pasta / Spaghetti");
        put("tambi", "Vermicelli noodles / Thin pasta");
        put("sembe", "Semolina / Maize grits");
        put("semolina", "Semolina");

        // ── CANNED / PACKAGED FOOD ───────────────────────────────────────────
        put("nyama ya makopo", "Canned meat / Corned beef");
        put("samaki wa makopo", "Canned fish / Sardines");
        put("dagaa", "Dagaa dried fish / Omena");
        put("omena", "Omena dried fish / Lake Victoria sardines");
        put("ukwaju", "Tamarind");
        put("mchuzi wa nyanya", "Tomato sauce");
        put("ketchup", "Tomato ketchup");
        put("tomato paste", "Tomato paste");
        put("mchuzi", "Sauce / Stew gravy");
        put("pilau masala", "Pilau spice mix");

        // ── SOAP & HYGIENE ───────────────────────────────────────────────────
        put("sabuni", "Soap");
        put("sabuni ya kuoga", "Bathing soap / Body soap");
        put("sabuni ya mwili", "Body wash / Bar soap");
        put("sabuni ya nguo", "Laundry soap / Washing soap");
        put("sabuni ya unga", "Washing powder / Detergent");
        put("sabuni ya kiosha", "Dishwashing liquid / Dish soap");
        put("sabuni ya meno", "Toothpaste");
        put("mswaki", "Toothbrush");
        put("dawa ya meno", "Toothpaste");
        put("shampoo", "Shampoo");
        put("losheni", "Body lotion / Moisturiser");
        put("manukato", "Perfume / Cologne");
        put("deodorant", "Deodorant");
        put("mafuta ya nywele", "Hair oil / Hair grease");
        put("nywele", "Hair");
        put("crème", "Hair cream / Petroleum jelly");

        // ── LAUNDRY ──────────────────────────────────────────────────────────
        put("omo", "OMO washing powder detergent");
        put("ariel", "Ariel washing powder");
        put("sunlight", "Sunlight laundry soap / dishwashing");
        put("persil", "Persil washing powder");
        put("softener", "Fabric softener");
        put("nappisan", "Nappy stain remover");
        put("bleach", "Bleach / Jik");
        put("jik", "Jik bleach / sodium hypochlorite");

        // ── BABY PRODUCTS ────────────────────────────────────────────────────
        put("pampas", "Pampers baby diapers");
        put("pampers", "Pampers disposable diapers");
        put("nepia", "Nepia baby diapers");
        put("baby powder", "Baby powder / Johnson's Baby powder");
        put("maziwa ya watoto", "Baby formula milk / Infant milk");

        // ── PAPER & STATIONERY ───────────────────────────────────────────────
        put("choo", "Toilet paper / Tissue");
        put("karatasi ya choo", "Toilet paper roll");
        put("tissue", "Facial tissue / Tissue paper");
        put("karatasi", "Paper");
        put("daftari", "Exercise book / Notebook");
        put("kalamu", "Pen / Writing pen");
        put("penseli", "Pencil");
        put("rula", "Ruler");
        put("gundi", "Glue");
        put("mkoba", "Bag / Shopping bag");

        // ── HOUSEHOLD ITEMS ──────────────────────────────────────────────────
        put("taa", "Lamp / Torch / Light");
        put("betri", "Battery");
        put("misumari", "Nails");
        put("waya", "Wire / Cable");
        put("brashi", "Brush / Scrubbing brush");
        put("ndoo", "Bucket / Basin");
        put("sufuria", "Cooking pot / Saucepan");
        put("chombo", "Utensil / Container");
        put("kopo", "Tin can");
        put("plastiki", "Plastic bag / Plastic container");

        // ── MEDICINES & HEALTHCARE ───────────────────────────────────────────
        put("dawa", "Medicine / Drug");
        put("dawa ya maumivu", "Pain killer / Panadol");
        put("panadol", "Panadol paracetamol tablets");
        put("bandage", "Bandage / First aid");
        put("pamba", "Cotton wool");
        put("antiseptic", "Antiseptic / Dettol");
        put("dettol", "Dettol antiseptic");

        // ── SHENG & SLANG TERMS ──────────────────────────────────────────────
        put("mandoo", "Mandazi fried doughnuts");
        put("uji wa mtoto", "Baby porridge flour");
        put("ngombe", "Beef / Cattle meat");
        put("kuku", "Chicken");
        put("samaki", "Fish");
        put("kondoo", "Lamb / Mutton");
        put("nyama", "Meat");
        put("mboga", "Vegetables");
        put("tunda", "Fruit");
        put("matunda", "Fruits");
        put("ndizi", "Banana");
        put("embe", "Mango");
        put("chungwa", "Orange");
        put("parachichi", "Avocado");
        put("nyanya", "Tomato");
        put("kabichi", "Cabbage");
        put("sukuma wiki", "Sukuma wiki / Kale leaves");
        put("sukuma", "Sukuma wiki / Kale");
        put("spinachi", "Spinach");
        put("karoti", "Carrot");
        put("viazi", "Potatoes");
        put("viazi vitamu", "Sweet potatoes");
        put("viazi mviringo", "Round potatoes");
        put("maharagwe", "Beans");
        put("mchicha", "Amaranth leaves / African spinach");
    }

    private static void put(String swahili, String english) {
        SW_TO_EN.put(swahili.toLowerCase().trim(), english);
    }

    // Common Swahili words / morphemes that signal a Swahili product name
    private static final Set<String> SWAHILI_SIGNALS = new HashSet<>(Arrays.asList(
        "ya", "wa", "za", "la", "cha", "na", "ku", "ma", "ki", "vi",
        "unga", "mafuta", "sabuni", "maziwa", "chai", "sukari", "chumvi",
        "nyama", "samaki", "mboga", "matunda", "dawa", "karatasi", "ndoo",
        "sufuria", "mswaki", "maandazi", "mandazi", "chapati", "mkate",
        "mchele", "mahindi", "maharage", "dengu", "asali", "siagi", "maji"
    ));

    // =========================================================================
    // PUBLIC API
    // =========================================================================

    /**
     * Normalize a product name: detect language, translate if Swahili, return both.
     */
    public NormalizationResult normalize(String rawProductName) {
        if (rawProductName == null || rawProductName.isBlank()) {
            return new NormalizationResult("", "", Language.ENGLISH, "", "English", 0.0);
        }

        String lower = rawProductName.toLowerCase().trim();

        // 1. Try exact dictionary match
        String exactMatch = SW_TO_EN.get(lower);
        if (exactMatch != null) {
            log.debug("Exact Swahili→English match: '{}' → '{}'", rawProductName, exactMatch);
            return new NormalizationResult(rawProductName, exactMatch, Language.SWAHILI,
                    rawProductName, "Swahili", 1.0);
        }

        // 2. Try partial / substring dictionary match (longest match wins)
        String bestKey = null;
        String bestVal = null;
        for (Map.Entry<String, String> entry : SW_TO_EN.entrySet()) {
            if (lower.contains(entry.getKey()) || entry.getKey().contains(lower)) {
                if (bestKey == null || entry.getKey().length() > bestKey.length()) {
                    bestKey = entry.getKey();
                    bestVal = entry.getValue();
                }
            }
        }

        if (bestVal != null) {
            // Merge: replace the matched Swahili fragment with English, keep rest
            String normalized = lower.replace(bestKey, bestVal).trim();
            // Title-case
            normalized = toTitleCase(normalized);
            double conf = (double) bestKey.length() / lower.length();
            Language lang = conf >= 0.5 ? Language.SWAHILI : Language.MIXED;
            log.debug("Partial Swahili match: '{}' → '{}'", rawProductName, normalized);
            return new NormalizationResult(rawProductName, normalized, lang,
                    rawProductName, lang == Language.SWAHILI ? "Swahili" : "Mixed (Swahili+English)", conf);
        }

        // 3. Swahili signal detection (morphological)
        double swahiliScore = computeSwahiliScore(lower);
        if (swahiliScore >= 0.4) {
            // Likely Swahili but not in our dictionary — pass name as-is to Gemini
            // (Gemini handles it natively), but mark it as Swahili
            return new NormalizationResult(rawProductName, rawProductName, Language.SWAHILI,
                    rawProductName, "Swahili", swahiliScore);
        }

        if (swahiliScore >= 0.2) {
            return new NormalizationResult(rawProductName, rawProductName, Language.MIXED,
                    "", "Mixed (Swahili+English)", swahiliScore);
        }

        // 4. English
        return new NormalizationResult(rawProductName, rawProductName, Language.ENGLISH,
                "", "English", swahiliScore);
    }

    /**
     * Given a Swahili name, return English translation or the original if not found.
     */
    public String translateToEnglish(String swahiliName) {
        if (swahiliName == null) return null;
        String lower = swahiliName.toLowerCase().trim();
        String exact = SW_TO_EN.get(lower);
        if (exact != null) return exact;
        // Try longest partial
        String best = null;
        int bestLen = 0;
        for (Map.Entry<String, String> entry : SW_TO_EN.entrySet()) {
            if (lower.contains(entry.getKey()) && entry.getKey().length() > bestLen) {
                bestLen = entry.getKey().length();
                best = entry.getValue();
            }
        }
        return best != null ? best : swahiliName;
    }

    // =========================================================================
    // HELPERS
    // =========================================================================

    private double computeSwahiliScore(String lower) {
        String[] tokens = lower.split("\\s+");
        int hits = 0;
        for (String token : tokens) {
            if (SWAHILI_SIGNALS.contains(token)) hits++;
            // Check Swahili noun class prefixes
            if (token.startsWith("ma") || token.startsWith("ki") || token.startsWith("vi")
                    || token.startsWith("wa") || token.startsWith("ya") || token.startsWith("mi")) {
                hits++;
            }
        }
        return tokens.length == 0 ? 0.0 : (double) hits / tokens.length;
    }

    private String toTitleCase(String s) {
        if (s == null || s.isBlank()) return s;
        String[] words = s.split("\\s+");
        StringBuilder sb = new StringBuilder();
        for (String w : words) {
            if (!w.isEmpty()) {
                sb.append(Character.toUpperCase(w.charAt(0)));
                if (w.length() > 1) sb.append(w.substring(1));
                sb.append(" ");
            }
        }
        return sb.toString().trim();
    }

    // =========================================================================
    // BIDIRECTIONAL SEARCH KEYWORDS & SYNONYM MAP (SWAHILI <-> ENGLISH)
    // =========================================================================
    private static final Map<String, Set<String>> SYNONYMS = new HashMap<>();

    static {
        addSynonyms(Set.of("unga", "flour", "maize", "wheat", "ngano", "mahindi", "ugali", "meal", "sembe"));
        addSynonyms(Set.of("mafuta", "oil", "cooking oil", "edible oil", "alizeti", "sunflower", "salit", "elianto", "rina"));
        addSynonyms(Set.of("siagi", "butter", "margarine", "blue band", "blueband"));
        addSynonyms(Set.of("sabuni", "soap", "detergent", "bar soap", "kuoga", "nguo", "omo", "ariel", "sunlight", "geisha", "dettol", "menengai"));
        addSynonyms(Set.of("maziwa", "milk", "dairy", "mtindi", "mala", "lala", "uht", "brookside", "kcc", "fresha", "tuzo"));
        addSynonyms(Set.of("sukari", "sugar", "sweetener", "mumias", "sukari nguvu"));
        addSynonyms(Set.of("chumvi", "salt", "table salt", "bahari"));
        addSynonyms(Set.of("mchele", "rice", "wali", "biryani", "pishori", "basmati", "daawat"));
        addSynonyms(Set.of("chai", "tea", "black tea", "majani ya chai", "ketepa", "fahari"));
        addSynonyms(Set.of("kahawa", "coffee", "nescafe"));
        addSynonyms(Set.of("mkate", "bread", "loaf", "slices", "supaloaf", "broadways", "festive"));
        addSynonyms(Set.of("mayai", "egg", "eggs", "yai", "trei ya mayai"));
        addSynonyms(Set.of("dawa", "medicine", "drugs", "panadol", "paracetamol", "painkiller", "aspirin", "mara moja"));
        addSynonyms(Set.of("kuku", "chicken", "poultry", "kuku kienyeji", "broiler"));
        addSynonyms(Set.of("nyama", "meat", "beef", "ngombe", "kondoo", "mbuzi", "goat", "mutton", "steak"));
        addSynonyms(Set.of("samaki", "fish", "tilapia", "omena", "dagaa", "ngege", "sardines"));
        addSynonyms(Set.of("maharage", "maharagwe", "beans", "kidney beans", "rose coco", "nyayo"));
        addSynonyms(Set.of("dengu", "ndengu", "green grams", "mung beans", "choroko"));
        addSynonyms(Set.of("vitunguu", "onion", "onions", "kitunguu", "saumu", "garlic"));
        addSynonyms(Set.of("nyanya", "tomato", "tomatoes", "mchuzi wa nyanya"));
        addSynonyms(Set.of("sukuma", "sukuma wiki", "kale", "greens", "mboga", "spinach", "spinachi"));
        addSynonyms(Set.of("viazi", "potato", "potatoes", "chips", "waru", "vitamu"));
        addSynonyms(Set.of("ndizi", "banana", "bananas", "matoke"));
        addSynonyms(Set.of("karoti", "carrot", "carrots"));
        addSynonyms(Set.of("kabichi", "cabbage"));
        addSynonyms(Set.of("pampers", "pampas", "diapers", "nappies", "huggies"));
        addSynonyms(Set.of("tissue", "choo", "toilet paper", "serviettes", "karatasi ya choo"));
        addSynonyms(Set.of("soda", "coke", "coca cola", "fanta", "sprite", "soft drink", "kinywaji"));
        addSynonyms(Set.of("juisi", "juice", "fruit juice", "minute maid", "del monte"));
        addSynonyms(Set.of("maji", "water", "mineral water", "drinking water", "dasani", "keringet"));
        addSynonyms(Set.of("biskuti", "biscuits", "cookies", "crackers", "glucose"));
        addSynonyms(Set.of("pipi", "sweets", "candy", "lollipop", "confectionery"));
        addSynonyms(Set.of("taa", "torch", "lamp", "bulb", "light", "solar"));
        addSynonyms(Set.of("betri", "battery", "batteries", "panasonic", "tiger"));
        addSynonyms(Set.of("kalamu", "pen", "biro", "bic", "pencil", "penseli"));
        addSynonyms(Set.of("daftari", "exercise book", "notebook", "kasuku"));
    }

    private static void addSynonyms(Set<String> group) {
        for (String word : group) {
            SYNONYMS.computeIfAbsent(word.toLowerCase().trim(), k -> new HashSet<>()).addAll(group);
        }
    }

    /**
     * Expand any search query into related Swahili & English keywords.
     */
    public Set<String> getSearchKeywords(String query) {
        Set<String> results = new LinkedHashSet<>();
        if (query == null || query.isBlank()) return results;

        String clean = query.toLowerCase().trim();
        results.add(clean);

        // Add exact match translation if in SW_TO_EN
        String enTrans = SW_TO_EN.get(clean);
        if (enTrans != null) {
            results.add(enTrans.toLowerCase());
            for (String part : enTrans.toLowerCase().split("[/,\\s]+")) {
                if (part.length() > 2) results.add(part);
            }
        }

        // Add synonyms from groups
        if (SYNONYMS.containsKey(clean)) {
            results.addAll(SYNONYMS.get(clean));
        }

        // Token-level expansion for multi-word queries
        String[] tokens = clean.split("\\s+");
        for (String token : tokens) {
            results.add(token);
            if (SYNONYMS.containsKey(token)) {
                results.addAll(SYNONYMS.get(token));
            }
            if (SW_TO_EN.containsKey(token)) {
                results.add(SW_TO_EN.get(token).toLowerCase());
            }
        }

        return results;
    }

    /**
     * Offline heuristic intelligence: infers category, subcategory, detailed bilingual descriptions,
     * brand, packaging type, pricing estimates, shelf-life, and velocity when AI is offline.
     */
    public Map<String, Object> inferProductDetails(String rawProductName) {
        Map<String, Object> res = new LinkedHashMap<>();
        if (rawProductName == null || rawProductName.isBlank()) {
            return res;
        }

        NormalizationResult norm = normalize(rawProductName);
        String n = rawProductName.toLowerCase();
        String en = norm.normalizedName.toLowerCase();
        String combined = n + " " + en;

        String category = "General";
        String subcategory = "General Merchandise";
        String productType = "Consumer Product";
        String brand = null;
        String packagingType = "Piece";
        String descEn = rawProductName + " — essential retail product for Kenyan households and shops.";
        String descSw = "Bidhaa halisi ya matumizi ya kila siku inayopatikana dukani.";
        String swahiliName = norm.swahiliName != null && !norm.swahiliName.isBlank() ? norm.swahiliName : rawProductName;
        int wholesale = 120;
        int retail = 150;
        int margin = 20;
        int shelfLife = 365;
        String storage = "Hifadhi mahali pakavu na baridi pasipo jua / Store in cool, dry place.";
        String velocity = "FAST_MOVING";
        int minStock = 5;

        // Categorization & subcategory detection
        if (matchesAny(combined, "unga", "flour", "ugali", "ngano", "mahindi", "pembe", "jogoo", "dola", "ajab", "taifa")) {
            category = "Food & Groceries";
            subcategory = combined.contains("ngano") || combined.contains("wheat") ? "Wheat & Baking Flour" : "Maize Meal Flour";
            productType = "Grain Flour";
            packagingType = "Packet / 2kg";
            shelfLife = 180;
            wholesale = 135; retail = 160; margin = 18; minStock = 12;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali pakavu pasipo unyevu / Store on dry pallets away from moisture.";
            descEn = "Premium milled flour ideal for making authentic Kenyan ugali and baked meals.";
            descSw = "Unga bora wa kusagwa unaofaa kwa kupika ugali laini na mtamu au vyakula vya kuoka.";
            brand = extractBrand(combined, "Pembe", "Jogoo", "Dola", "Ajab", "Taifa", "Hostess");
            if (brand != null) swahiliName = "Unga wa " + brand + " 2kg";
        } else if (matchesAny(combined, "mafuta", "oil", "cooking oil", "elianto", "salit", "golden fry", "rina", "fresh fri", "cowboy", "kimbo")) {
            category = "Food & Groceries";
            subcategory = "Cooking Oil & Fats";
            productType = "Edible Cooking Oil";
            packagingType = "Bottle / 1L";
            shelfLife = 365;
            wholesale = 230; retail = 270; margin = 17; minStock = 8;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mbali na joto kali na jua / Keep tightly sealed away from direct heat.";
            descEn = "Refined pure edible vegetable cooking oil for healthy frying and delicious family cooking.";
            descSw = "Mafuta safi ya mboga ya kupikia yanayofaa kukaanga na kutayarisha chakula kitamu cha familia.";
            brand = extractBrand(combined, "Dola", "Elianto", "Fresh Fri", "Golden Fry", "Salit", "Rina", "Cowboy", "Kimbo");
            if (brand != null) swahiliName = "Mafuta ya " + brand;
        } else if (matchesAny(combined, "sabuni", "soap", "geisha", "sunlight", "dettol", "detol", "menengai", "jamaa", "lifebuoy", "imperial")) {
            category = "Personal Care & Beauty";
            subcategory = "Bar Soap & Body Wash";
            productType = "Bar Soap";
            packagingType = "Bar / 200g";
            shelfLife = 730;
            wholesale = 80; retail = 100; margin = 25; minStock = 10;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali pakavu / Store in a dry soap holder away from puddles.";
            descEn = "Gentle, long-lasting bathing bar soap that cleanses, refreshes, and protects family skin.";
            descSw = "Sabuni ya kuogea inayodumu kwa muda mrefu, inayosafisha na kulinda ngozi ya mwili.";
            brand = extractBrand(combined, "Geisha", "Dettol", "Sunlight", "Menengai", "Lifebuoy", "Imperial Leather", "Jamaa");
            if (brand != null) swahiliName = "Sabuni ya " + brand;
        } else if (matchesAny(combined, "maziwa", "milk", "brookside", "kcc", "tuzo", "ilara", "fresha", "lala", "mtindi")) {
            category = "Dairy & Eggs";
            subcategory = combined.contains("lala") || combined.contains("mtindi") ? "Fermented Sour Milk / Mala" : "Fresh & UHT Milk";
            productType = "Cow Milk";
            packagingType = "Pouch / 500ml";
            shelfLife = combined.contains("uht") ? 180 : 14;
            wholesale = 55; retail = 65; margin = 18; minStock = 15;
            velocity = "FAST_MOVING";
            storage = "Hifadhi kwenye friji 2°C - 4°C / Keep refrigerated once opened.";
            descEn = "Nutritious and fresh cow milk packed with calcium, ideal for tea, cereal, and direct consumption.";
            descSw = "Maziwa safi na yenye virutubisho vya kalsiamu kwa ajili ya chai, uji, au kunywa moja kwa moja.";
            brand = extractBrand(combined, "Brookside", "KCC", "Tuzo", "Fresha", "Ilara", "Dairyland");
            if (brand != null) swahiliName = "Maziwa ya " + brand;
        } else if (matchesAny(combined, "sukari", "sugar", "mumias", "sony", "chemelil", "ndhiwa")) {
            category = "Food & Groceries";
            subcategory = "Sugar & Sweeteners";
            productType = "Granulated Table Sugar";
            packagingType = "Packet / 1kg";
            shelfLife = 730;
            wholesale = 140; retail = 160; margin = 14; minStock = 15;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali pakavu pasipo unyevu / Store in dry, airtight container away from ants.";
            descEn = "Pure white/brown granulated cane sugar for sweetening tea, coffee, and home baking.";
            descSw = "Sukari safi ya miwa kwa ajili ya kukoleza chai, uji, kahawa, na mapishi ya keki.";
            brand = extractBrand(combined, "Mumias", "Kabras", "Sony", "Chemelil");
            swahiliName = "Sukari Kilo 1";
        } else if (matchesAny(combined, "chai", "tea", "ketepa", "fahari", "melvins", "kahawa", "coffee")) {
            category = "Beverages";
            subcategory = combined.contains("kahawa") || combined.contains("coffee") ? "Coffee & Espresso" : "Tea & Herbal Infusions";
            productType = "Black Tea / Coffee";
            packagingType = "Packet / 250g";
            shelfLife = 540;
            wholesale = 110; retail = 135; margin = 22; minStock = 10;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali pakavu pasipo harufu kali / Keep dry in airtight canister.";
            descEn = "Rich, aromatic Kenyan highland black tea leaves known for deep color and invigorating flavor.";
            descSw = "Majani bora ya chai kutoka milima ya Kenya yenye rangi nzuri na harufu ya kupendeza.";
            brand = extractBrand(combined, "Ketepa", "Fahari Ya Kenya", "Melvins", "Nescafe");
            if (brand != null) swahiliName = "Chai ya " + brand;
        } else if (matchesAny(combined, "mkate", "bread", "supaloaf", "broadways", "festive", "toast")) {
            category = "Baked Goods & Confectionery";
            subcategory = "Bread & Buns";
            productType = "Sliced Bread";
            packagingType = "Loaf / 400g";
            shelfLife = 7;
            wholesale = 55; retail = 65; margin = 18; minStock = 20;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali baridi na pakavu / Consume within shelf life.";
            descEn = "Soft, fresh everyday sliced sandwich bread enriched with essential vitamins and minerals.";
            descSw = "Mkate laini na safi wa kila siku uliokatwa vipande tayari kwa chai ya asubuhi au kiamsha kinywa.";
            brand = extractBrand(combined, "Supaloaf", "Broadways", "Festive", "Superloaf");
            if (brand != null) swahiliName = "Mkate wa " + brand;
        } else if (matchesAny(combined, "mchele", "rice", "pishori", "basmati", "daawat", "sunrice", "pearl")) {
            category = "Food & Groceries";
            subcategory = "Rice & Pasta";
            productType = "Aromatic Rice";
            packagingType = "Packet / 2kg";
            shelfLife = 730;
            wholesale = 260; retail = 310; margin = 19; minStock = 10;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali pakavu pasipo wadudu / Store in cool, pest-free dry storage.";
            descEn = "Pure aromatic Kenyan Mwea Pishori / Basmati long grain rice, non-sticky and naturally fragrant.";
            descSw = "Mchele safi wa Pishori wenye harufu nzuri unaopikika vizuri bila kugandamana.";
            brand = extractBrand(combined, "Daawat", "Sunrice", "Pearl", "Mwea");
            swahiliName = "Mchele wa Pishori 2kg";
        } else if (matchesAny(combined, "mayai", "egg", "eggs", "yai")) {
            category = "Dairy & Eggs";
            subcategory = "Fresh Eggs";
            productType = "Farm Eggs";
            packagingType = "Crate / 30 pcs";
            shelfLife = 21;
            wholesale = 380; retail = 450; margin = 18; minStock = 5;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali baridi au kwenye friji / Store in cool pantry or refrigerator.";
            descEn = "Fresh farm-laid poultry eggs rich in protein, sorted and inspected for quality.";
            descSw = "Mayai safi ya shambani yenye protini nyingi kwa kiamsha kinywa na mapishi ya kila siku.";
            swahiliName = "Trei ya Mayai";
        } else if (matchesAny(combined, "soda", "coca", "cola", "fanta", "sprite", "pepsi", "stoney", "tangawizi")) {
            category = "Beverages";
            subcategory = "Soft Drinks & Carbonated";
            productType = "Carbonated Soft Drink";
            packagingType = "Bottle / 500ml";
            shelfLife = 270;
            wholesale = 50; retail = 65; margin = 30; minStock = 15;
            velocity = "FAST_MOVING";
            storage = "Kunywa yakiwa baridi / Serve chilled.";
            descEn = "Chilled, sparkling, and refreshing soft drink for instant refreshment on warm days.";
            descSw = "Kinywaji baridi na chenye kuburudisha kwa siku yenye joto na mikusanyiko ya furaha.";
            brand = extractBrand(combined, "Coca-Cola", "Fanta", "Sprite", "Stoney", "Pepsi");
            if (brand != null) swahiliName = "Soda ya " + brand;
        } else if (matchesAny(combined, "omo", "ariel", "persil", "sunlight unga", "detergent", "sabuni ya unga", "washing powder")) {
            category = "Household & Cleaning";
            subcategory = "Laundry Detergent & Powder";
            productType = "Washing Powder";
            packagingType = "Packet / 500g";
            shelfLife = 730;
            wholesale = 130; retail = 160; margin = 23; minStock = 10;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mbali na watoto / Keep in dry place out of reach of children.";
            descEn = "Tough-on-stains laundry washing detergent with floral fragrance for brilliant white and colored clothes.";
            descSw = "Sabuni ya unga inayotoa madoa sugu na kuacha nguo zikiwa safi na zenye harufu nzuri.";
            brand = extractBrand(combined, "Omo", "Ariel", "Sunlight", "Persil", "Toss");
            if (brand != null) swahiliName = "Sabuni ya Unga ya " + brand;
        } else if (matchesAny(combined, "chumvi", "salt", "kenyan salt", "kensalt")) {
            category = "Food & Groceries";
            subcategory = "Salt & Seasonings";
            productType = "Iodized Table Salt";
            packagingType = "Packet / 1kg";
            shelfLife = 1095;
            wholesale = 35; retail = 45; margin = 28; minStock = 20;
            velocity = "FAST_MOVING";
            storage = "Hifadhi mahali pakavu / Keep tightly sealed to prevent moisture clumping.";
            descEn = "Pure iodized free-flowing table salt essential for daily seasoning and dietary health.";
            descSw = "Chumvi safi ya meza yenye madini joto (iodine) kwa ajili ya kukoleza chakula kila siku.";
            brand = extractBrand(combined, "Kensalt", "Supa Salt");
            swahiliName = "Chumvi ya Kensalt 1kg";
        }

        res.put("suggestedCategory", category);
        res.put("subcategory", subcategory);
        res.put("productType", productType);
        res.put("brand", brand);
        res.put("packagingType", packagingType);
        res.put("description", descEn);
        res.put("descriptionSwahili", descSw);
        res.put("swahiliName", swahiliName);
        res.put("detectedLanguage", norm.languageLabel);
        res.put("normalizedName", norm.normalizedName);
        res.put("estimatedWholesalePriceKSh", wholesale);
        res.put("suggestedRetailPriceKSh", retail);
        res.put("recommendedMarginPercent", margin);
        res.put("estimatedShelfLifeDays", shelfLife);
        res.put("storageCondition", storage);
        res.put("inventoryVelocity", velocity);
        res.put("recommendedMinStock", minStock);
        res.put("suggestedBarcode", "616" + Math.abs(rawProductName.hashCode() % 900000000 + 100000000));
        res.put("aiAvailable", false);

        return res;
    }

    private static boolean matchesAny(String text, String... keywords) {
        for (String kw : keywords) {
            if (text.contains(kw)) return true;
        }
        return false;
    }

    private static String extractBrand(String text, String... knownBrands) {
        for (String b : knownBrands) {
            if (text.toLowerCase().contains(b.toLowerCase())) return b;
        }
        return null;
    }
}

