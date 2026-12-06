import { getGeminiModel, isGeminiConfigured } from "./receipt-parser.ts";
import { inferShelfLifeFromName } from "./shelf-life.ts";
import type {
  CookingPreferences,
  GeneratedRecipeDraft,
  InventoryItemWithProduct,
  ProductCategory,
  Recipe,
  RecipeGenerationRequest,
  RecipeGenerationResult,
  RecipeIngredient,
} from "./types.ts";

const VALID_CATEGORIES = new Set<ProductCategory>([
  "produce",
  "dairy",
  "meat_seafood",
  "bakery",
  "pantry_staples",
  "spices",
  "beverages",
  "condiments",
  "frozen",
  "snacks",
  "other",
]);

function sanitizeCategory(val: unknown, fallback: ProductCategory): ProductCategory {
  if (typeof val === "string" && VALID_CATEGORIES.has(val as ProductCategory)) {
    return val as ProductCategory;
  }
  return fallback;
}

function buildDemoRecipes(params: {
  count: number;
  servings: number;
  preferences: CookingPreferences;
  inventory: InventoryItemWithProduct[];
  excludeTitles: string[];
}): GeneratedRecipeDraft[] {
  const storeTag = params.preferences.preferredStores[0] || "Trader Joe's";
  const excludeSet = new Set(params.excludeTitles.map((t) => t.toLowerCase().trim()));
  const inventoryNames = params.inventory.map((i) => i.product.name.toLowerCase());

  const pool: GeneratedRecipeDraft[] = [
    {
      title: "Garlicky Chicken & Spinach Skillet Pasta",
      description:
        "A fast one-pan weeknight dinner built around staples and fresh spinach, great for leftovers.",
      categories: ["Dinner", "Weeknight", "High Protein", storeTag],
      servings: params.servings,
      prepMinutes: 10,
      cookMinutes: 20,
      ingredients: [
        {
          name: "Chicken Breast",
          quantity: 1,
          unit: "lb",
          notes: "cut into bite-size pieces",
          category: "meat_seafood",
          optional: false,
          rawText: "1 lb chicken breast, cut into bite-size pieces",
        },
        {
          name: "Baby Spinach",
          quantity: 3,
          unit: "cup",
          notes: "roughly chopped",
          category: "produce",
          optional: false,
          rawText: "3 cups baby spinach, roughly chopped",
        },
        {
          name: "Pasta Sauce",
          quantity: 1,
          unit: "jar",
          notes: "marinara or roasted garlic",
          category: "condiments",
          optional: false,
          rawText: "1 jar pasta sauce (marinara or roasted garlic)",
        },
        {
          name: "Penne Pasta",
          quantity: 8,
          unit: "oz",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "8 oz penne pasta",
        },
        {
          name: "Garlic",
          quantity: 3,
          unit: "clove",
          notes: "minced",
          category: "produce",
          optional: false,
          rawText: "3 cloves garlic, minced",
        },
        {
          name: "Parmesan Cheese",
          quantity: 0.5,
          unit: "cup",
          notes: "grated",
          category: "dairy",
          optional: false,
          rawText: "1/2 cup grated Parmesan cheese",
        },
        {
          name: "Olive Oil",
          quantity: 1,
          unit: "tbsp",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "1 tbsp olive oil",
        },
      ],
      instructions: [
        "Bring a pot of salted water to a boil and cook pasta until al dente, reserving 1/2 cup pasta water.",
        "Heat olive oil in a large skillet over medium-high heat. Season chicken with salt and pepper and sear 5–6 minutes until cooked through.",
        "Stir in minced garlic for 30 seconds until fragrant, then pour in pasta sauce and bring to a gentle simmer.",
        "Fold in baby spinach until wilted, then toss with drained pasta and a splash of pasta water.",
        "Finish with grated Parmesan cheese and divide into meal containers or bowls.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Built for ${params.servings} meals with easy ${storeTag} ingredients and pantry-friendly staples.`,
      usesPantryItems: ["Chicken Breast", "Baby Spinach", "Pasta Sauce"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Crispy Chili Crisp Dumpling & Bok Choy Soup",
      description:
        "Cozy 15-minute broth bowl using freezer dumplings, fresh greens, and savory aromatics.",
      categories: ["Dinner", "Quick", storeTag, "Comfort Food"],
      servings: params.servings,
      prepMinutes: 5,
      cookMinutes: 12,
      ingredients: [
        {
          name: "Frozen Dumplings",
          quantity: 1,
          unit: "bag",
          notes: "chicken or pork gyoza",
          category: "frozen",
          optional: false,
          rawText: "1 bag frozen dumplings (chicken or pork gyoza)",
        },
        {
          name: "Chicken Broth",
          quantity: 4,
          unit: "cup",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "4 cups chicken broth",
        },
        {
          name: "Baby Bok Choy",
          quantity: 2,
          unit: "head",
          notes: "halved lengthwise",
          category: "produce",
          optional: false,
          rawText: "2 heads baby bok choy, halved lengthwise",
        },
        {
          name: "Green Onions",
          quantity: 3,
          unit: "stalk",
          notes: "thinly sliced",
          category: "produce",
          optional: false,
          rawText: "3 green onions, thinly sliced",
        },
        {
          name: "Soy Sauce",
          quantity: 2,
          unit: "tbsp",
          notes: null,
          category: "condiments",
          optional: false,
          rawText: "2 tbsp soy sauce",
        },
        {
          name: "Chili Onion Crunch",
          quantity: 1,
          unit: "tbsp",
          notes: "for topping",
          category: "condiments",
          optional: true,
          rawText: "1 tbsp chili onion crunch, for topping",
        },
      ],
      instructions: [
        "Bring chicken broth and soy sauce to a simmer in a medium pot.",
        "Add frozen dumplings and simmer gently for 5 minutes until heated through.",
        "Drop in halved baby bok choy and simmer 2 more minutes until tender-crisp.",
        "Ladle into bowls and top with sliced green onions and chili onion crunch.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Super fast ${storeTag}-style meal with minimal cleanup and easy reheating.`,
      usesPantryItems: ["Frozen Dumplings", "Chicken Broth"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Mediterranean Sheet-Pan Salmon & Shawarma Bowls",
      description:
        "Roasted salmon and zucchini over warm rice with creamy Greek yogurt garlic sauce.",
      categories: ["Dinner", "Meal Prep", "High Protein", storeTag],
      servings: params.servings,
      prepMinutes: 10,
      cookMinutes: 18,
      ingredients: [
        {
          name: "Salmon Fillets",
          quantity: 2,
          unit: "fillet",
          notes: "about 12 oz total",
          category: "meat_seafood",
          optional: false,
          rawText: "2 salmon fillets (about 12 oz total)",
        },
        {
          name: "Zucchini",
          quantity: 2,
          unit: "piece",
          notes: "sliced into half-moons",
          category: "produce",
          optional: false,
          rawText: "2 zucchini, sliced into half-moons",
        },
        {
          name: "Jasmine Rice",
          quantity: 1,
          unit: "cup",
          notes: "or frozen microwave rice pouch",
          category: "pantry_staples",
          optional: false,
          rawText: "1 cup jasmine rice (or frozen rice pouch)",
        },
        {
          name: "Greek Yogurt",
          quantity: 0.5,
          unit: "cup",
          notes: "plain",
          category: "dairy",
          optional: false,
          rawText: "1/2 cup plain Greek yogurt",
        },
        {
          name: "Lemon",
          quantity: 1,
          unit: "piece",
          notes: "juiced and zested",
          category: "produce",
          optional: false,
          rawText: "1 lemon, juiced and zested",
        },
        {
          name: "Cherry Tomatoes",
          quantity: 1,
          unit: "cup",
          notes: "halved",
          category: "produce",
          optional: false,
          rawText: "1 cup cherry tomatoes, halved",
        },
      ],
      instructions: [
        "Preheat oven to 425°F (220°C) and line a sheet pan with parchment.",
        "Toss zucchini and cherry tomatoes with olive oil, salt, pepper, and a pinch of cumin; spread around the edges of the pan.",
        "Place salmon fillets in the center, season with lemon zest, salt, and pepper, and roast 14–16 minutes until flaky.",
        "Stir Greek yogurt with half the lemon juice and a pinch of salt.",
        "Serve roasted salmon and vegetables over warm rice with a dollop of lemon yogurt sauce.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `High-protein sheet-pan dinner that packs cleanly into ${params.servings} meals.`,
      usesPantryItems: ["Greek Yogurt"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Crispy Black Bean & Avocado Breakfast-for-Dinner Tacos",
      description:
        "Warm tortillas stuffed with spiced black beans, soft-scrambled eggs, and creamy avocado.",
      categories: ["Dinner", "Quick", "Vegetarian", storeTag],
      servings: params.servings,
      prepMinutes: 8,
      cookMinutes: 12,
      ingredients: [
        {
          name: "Eggs",
          quantity: 4,
          unit: "piece",
          notes: "whisked",
          category: "dairy",
          optional: false,
          rawText: "4 eggs, whisked",
        },
        {
          name: "Avocados",
          quantity: 1,
          unit: "piece",
          notes: "sliced",
          category: "produce",
          optional: false,
          rawText: "1 avocado, sliced",
        },
        {
          name: "Black Beans",
          quantity: 1,
          unit: "can",
          notes: "drained and rinsed",
          category: "pantry_staples",
          optional: false,
          rawText: "1 can black beans, drained and rinsed",
        },
        {
          name: "Corn Tortillas",
          quantity: 6,
          unit: "piece",
          notes: null,
          category: "bakery",
          optional: false,
          rawText: "6 corn tortillas",
        },
        {
          name: "Salsa Verde",
          quantity: 0.5,
          unit: "cup",
          notes: null,
          category: "condiments",
          optional: false,
          rawText: "1/2 cup salsa verde",
        },
        {
          name: "Shredded Cheddar Cheese",
          quantity: 0.5,
          unit: "cup",
          notes: null,
          category: "dairy",
          optional: true,
          rawText: "1/2 cup shredded cheddar cheese",
        },
      ],
      instructions: [
        "Warm black beans in a small skillet with a splash of salsa verde and a pinch of cumin.",
        "Soft-scramble the eggs in a nonstick skillet over medium-low heat until just set.",
        "Warm corn tortillas directly over a gas burner or in a dry skillet for 20 seconds per side.",
        "Assemble tacos with beans, scrambled eggs, sliced avocado, salsa verde, and cheddar.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Uses fresh eggs and ripe avocados fast with a short ${storeTag} shopping list.`,
      usesPantryItems: ["Eggs", "Avocados"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
  ];

  const available = pool.filter((r) => !excludeSet.has(r.title.toLowerCase()));
  const selected = available.length >= params.count ? available : pool;
  return selected.slice(0, params.count);
}

export async function generatePersonalizedRecipes(params: {
  request: RecipeGenerationRequest;
  preferences: CookingPreferences;
  inventory: InventoryItemWithProduct[];
  existingRecipes: Recipe[];
}): Promise<RecipeGenerationResult> {
  const count = Math.max(
    1,
    Math.min(6, Math.round(params.request.count ?? params.preferences.defaultRecipesPerWeek ?? 2))
  );
  const servings = Math.max(
    1,
    Math.min(
      12,
      Math.round(params.request.servings ?? params.preferences.defaultServingsPerRecipe ?? 2)
    )
  );
  const usePantry = params.request.usePantry ?? params.preferences.prioritizePantry;
  const prioritizeExpiring = params.request.prioritizeExpiring ?? usePantry;
  const excludeTitles = [
    ...(params.request.excludeTitles ?? []),
    ...params.existingRecipes.slice(0, 25).map((r) => r.title),
  ];

  if (!isGeminiConfigured()) {
    return {
      recipes: buildDemoRecipes({
        count,
        servings,
        preferences: params.preferences,
        inventory: params.inventory,
        excludeTitles,
      }),
      mode: "demo",
    };
  }

  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getGeminiModel();

  const activeInventory = params.inventory.filter(
    (i) => i.quantity > 0 && i.freshnessStatus !== "expired"
  );
  const expiringItems = activeInventory.filter(
    (i) => i.freshnessStatus === "urgent" || i.freshnessStatus === "soon"
  );

  const pantrySummary = activeInventory.slice(0, 80).map((i) => ({
    name: i.product.name,
    quantity: i.quantity,
    unit: i.unit,
    location: i.location,
    freshness: i.freshnessStatus,
    daysLeft: i.daysUntilExpiration,
  }));

  const preferredStores = params.request.storeOverride?.trim()
    ? [params.request.storeOverride.trim()]
    : params.preferences.preferredStores;

  const prompt = `You are a practical, creative personal meal-planning chef inside a user's Digital Pantry app.
Generate exactly ${count} distinct, delicious, realistic home-cooking ${count === 1 ? "recipe" : "recipes"}, each scaled to ${servings} ${servings === 1 ? "serving" : "servings"}.

User's Cooking Profile:
- Preferred grocery store(s): ${preferredStores.length > 0 ? preferredStores.join(", ") : "Any standard US grocery store"}
- Typical routine: cooks ${params.preferences.cookSessionsPerWeek}x/week, ${params.preferences.mealsPerSession} meals per session
- Dietary preferences: ${params.preferences.dietaryPreferences.length > 0 ? params.preferences.dietaryPreferences.join(", ") : "None specified"}
- Disliked / avoid ingredients: ${params.preferences.dislikedIngredients.length > 0 ? params.preferences.dislikedIngredients.join(", ") : "None"}
- Favorite cuisines: ${params.preferences.cuisinePreferences.length > 0 ? params.preferences.cuisinePreferences.join(", ") : "Open to variety"}
- Max cook time preference: ${params.preferences.maxCookMinutes ? `${params.preferences.maxCookMinutes} minutes` : "Flexible"}
- Personal notes: ${params.preferences.customNotes || "None"}

This week's specific request:
- Number of recipes requested right now: ${count}
- Servings per recipe: ${servings}
- Extra request / mood: ${params.request.prompt?.trim() || "No extra constraints — surprise me with great weeknight meals!"}
- Use existing pantry items: ${usePantry ? "YES — intentionally build around items they already have when sensible." : "NO — feel free to suggest anything regardless of current pantry."}
- Prioritize expiring-soon items: ${prioritizeExpiring && expiringItems.length > 0 ? `YES — especially try to use: ${expiringItems.map((i) => `${i.product.name} (${i.daysUntilExpiration ?? 0}d left)`).join(", ")}` : "Not required"}

Current Active Pantry / Fridge / Freezer Inventory:
${usePantry ? JSON.stringify(pantrySummary) : "[]"}

Existing / Already-Suggested Titles to Avoid Repeating:
${JSON.stringify(excludeTitles.slice(0, 30))}

Strict Rules:
1. Return EXACTLY ${count} recipes in "recipes".
2. If preferred store includes Trader Joe's (or another specific store), design ingredients that are easy to buy at that store (and avoid obscure specialty items they don't carry).
3. Never include any disliked/avoided ingredients.
4. Make ingredients cleanly structured so the app can cross-check them against the user's pantry and generate a grocery list:
   - "name": clean canonical ingredient name matching pantry names when using pantry items (e.g. "Baby Spinach", "Chicken Breast")
   - "quantity": numeric amount (e.g. 1.5) or null
   - "unit": clean standard unit (e.g. "cup", "lb", "oz", "tbsp", "tsp", "clove", "can", "bag", "piece") or null
   - "notes": prep instructions (e.g. "diced", "rinsed") or null
   - "category": grocery aisle category
   - "optional": boolean
   - "rawText": readable ingredient line (e.g. "1 lb chicken breast, diced")
5. Include 2-4 useful categories per recipe (include the preferred store name if tailored to it, e.g. "Trader Joe's", plus tags like "Dinner", "Weeknight", "High Protein", "Quick").
6. Include a short, specific 1-sentence "whyThisFits" explaining why this recipe fits their week/store/pantry, and list any pantry item names used in "usesPantryItems".`;

  const responseSchema = {
    type: "OBJECT",
    properties: {
      recipes: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" },
            description: { type: "STRING" },
            categories: { type: "ARRAY", items: { type: "STRING" } },
            servings: { type: "INTEGER" },
            prepMinutes: { type: "INTEGER", nullable: true },
            cookMinutes: { type: "INTEGER", nullable: true },
            whyThisFits: { type: "STRING" },
            usesPantryItems: { type: "ARRAY", items: { type: "STRING" } },
            ingredients: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  name: { type: "STRING" },
                  quantity: { type: "NUMBER", nullable: true },
                  unit: { type: "STRING", nullable: true },
                  notes: { type: "STRING", nullable: true },
                  category: {
                    type: "STRING",
                    enum: [
                      "produce",
                      "dairy",
                      "meat_seafood",
                      "bakery",
                      "pantry_staples",
                      "spices",
                      "beverages",
                      "condiments",
                      "frozen",
                      "snacks",
                      "other",
                    ],
                  },
                  optional: { type: "BOOLEAN" },
                  rawText: { type: "STRING" },
                },
                required: ["name", "category", "rawText"],
              },
            },
            instructions: { type: "ARRAY", items: { type: "STRING" } },
          },
          required: ["title", "description", "ingredients", "instructions", "whyThisFits"],
        },
      },
    },
    required: ["recipes"],
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.75,
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini recipe generation failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!jsonText) {
    throw new Error("Gemini returned an empty response for recipe generation.");
  }

  const parsed = JSON.parse(jsonText) as {
    recipes?: Array<Partial<GeneratedRecipeDraft>>;
  };

  const storeLabel = preferredStores[0] ? `${preferredStores[0]} AI Chef` : "Gemini AI Chef";

  const drafts: GeneratedRecipeDraft[] = (parsed.recipes ?? [])
    .filter((r) => r && r.title && r.title.trim())
    .slice(0, count)
    .map((r) => {
      const ingredients: RecipeIngredient[] = Array.isArray(r.ingredients)
        ? r.ingredients
            .filter((i) => i && (i.name || i.rawText))
            .map((i) => {
              const name = (i.name || i.rawText || "").trim();
              const inferred = inferShelfLifeFromName(name);
              return {
                name,
                quantity:
                  typeof i.quantity === "number" && Number.isFinite(i.quantity) && i.quantity > 0
                    ? i.quantity
                    : null,
                unit: typeof i.unit === "string" && i.unit.trim() ? i.unit.trim() : null,
                notes: typeof i.notes === "string" && i.notes.trim() ? i.notes.trim() : null,
                category: sanitizeCategory(i.category, inferred.category),
                optional: Boolean(i.optional),
                rawText: (i.rawText || name).trim(),
              };
            })
        : [];

      return {
        title: r.title!.trim(),
        description: r.description?.trim() || null,
        categories: Array.isArray(r.categories)
          ? r.categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
          : [],
        servings:
          typeof r.servings === "number" && Number.isFinite(r.servings) && r.servings > 0
            ? Math.round(r.servings)
            : servings,
        prepMinutes:
          typeof r.prepMinutes === "number" && Number.isFinite(r.prepMinutes)
            ? Math.max(0, Math.round(r.prepMinutes))
            : null,
        cookMinutes:
          typeof r.cookMinutes === "number" && Number.isFinite(r.cookMinutes)
            ? Math.max(0, Math.round(r.cookMinutes))
            : null,
        ingredients,
        instructions: Array.isArray(r.instructions)
          ? r.instructions
              .filter((s): s is string => typeof s === "string")
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
        sourceType: "ai_generated",
        sourceUrl: null,
        sourceName: storeLabel,
        whyThisFits: r.whyThisFits?.trim() || null,
        usesPantryItems: Array.isArray(r.usesPantryItems)
          ? r.usesPantryItems.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          : [],
      };
    });

  if (drafts.length === 0) {
    throw new Error("Could not generate recipes. Please try again.");
  }

  return { recipes: drafts, mode: "gemini" };
}
