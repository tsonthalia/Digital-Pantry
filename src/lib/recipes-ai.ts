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

const TITLE_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "the",
  "with",
  "in",
  "on",
  "of",
  "for",
  "style",
  "easy",
  "quick",
  "simple",
  "crispy",
  "creamy",
  "spicy",
  "smoky",
  "savory",
  "cozy",
  "loaded",
  "roasted",
  "baked",
  "garlicky",
  "one",
  "pan",
  "pot",
  "sheet",
  "skillet",
  "bowl",
  "bowls",
  "dinner",
  "weeknight",
  "recipe",
  "trader",
  "joe",
  "joes",
]);

const COOKING_STYLES = [
  "sheet-pan roast",
  "quick wok stir-fry",
  "cozy simmered soup or stew",
  "tacos, wraps, or quesadillas",
  "saucy pasta or noodle dish",
  "warm grain & roasted veggie bowl",
  "spiced curry or braised skillet",
  "loaded flatbread, pita, or melt",
  "baked casserole or skillet gratin",
  "fried rice or savory risotto",
  "hearty warm salad with crispy topping",
  "shakshuka, frittata, or savory bake",
];

const FLAVOR_PROFILES = [
  "Mediterranean lemon-herb & feta/yogurt",
  "Mexican smoky cumin, lime & salsa",
  "Thai coconut, ginger & basil",
  "Italian roasted tomato, garlic & basil",
  "Indian spiced tomato-masala or dal",
  "Korean sweet-savory gochujang & sesame",
  "Japanese miso-sesame & scallions",
  "Middle Eastern tahini, za'atar & roasted veggies",
  "Bright citrus-ginger peanut or soy glaze",
  "Classic comfort garlic-herb & parmesan",
];

function sanitizeCategory(val: unknown, fallback: ProductCategory): ProductCategory {
  if (typeof val === "string" && VALID_CATEGORIES.has(val as ProductCategory)) {
    return val as ProductCategory;
  }
  return fallback;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function normalizeRecipeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function extractCoreTitleTokens(title: string): string[] {
  const tokens = normalizeRecipeTitle(title)
    .split(" ")
    .filter((token) => token.length >= 2 && !TITLE_STOP_WORDS.has(token))
    .map((token) => (token.length > 4 && token.endsWith("s") ? token.slice(0, -1) : token));
  return Array.from(new Set(tokens));
}

export function isTooSimilarRecipeTitle(a: string, b: string): boolean {
  const normA = normalizeRecipeTitle(a);
  const normB = normalizeRecipeTitle(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const coreA = extractCoreTitleTokens(a);
  const coreB = extractCoreTitleTokens(b);
  if (coreA.length === 0 || coreB.length === 0) {
    return normA === normB;
  }

  const keyA = coreA.join(" ");
  const keyB = coreB.join(" ");
  if (keyA === keyB) return true;

  const setA = new Set(coreA);
  const setB = new Set(coreB);
  const intersection = coreA.filter((t) => setB.has(t)).length;
  const minLen = Math.min(setA.size, setB.size);

  // If 2+ core tokens overlap and cover >= 75% of the shorter recipe's core dish words,
  // it's almost certainly a lightly renamed variant of the same dish.
  if (minLen >= 2 && intersection / minLen >= 0.75) {
    return true;
  }

  return false;
}

export function deduplicateExcludeTitles(titles: string[], limit = 60): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of titles) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const key = normalizeRecipeTitle(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
    if (result.length >= limit) break;
  }
  return result;
}

export function filterUniqueRecipeDrafts(
  candidates: GeneratedRecipeDraft[],
  excludeTitles: string[]
): { unique: GeneratedRecipeDraft[]; rejectedTitles: string[] } {
  const unique: GeneratedRecipeDraft[] = [];
  const rejectedTitles: string[] = [];

  for (const draft of candidates) {
    const conflictsWithExcluded = excludeTitles.some((ex) =>
      isTooSimilarRecipeTitle(draft.title, ex)
    );
    const conflictsWithAccepted = unique.some((accepted) =>
      isTooSimilarRecipeTitle(draft.title, accepted.title)
    );

    if (conflictsWithExcluded || conflictsWithAccepted) {
      rejectedTitles.push(draft.title);
      continue;
    }

    unique.push(draft);
  }

  return { unique, rejectedTitles };
}

function pickCulinaryAngles(count: number, preferences: CookingPreferences): string[] {
  const styles = shuffleArray(COOKING_STYLES);
  const preferredCuisines = preferences.cuisinePreferences.filter(Boolean);
  const profiles =
    preferredCuisines.length > 0
      ? shuffleArray([
          ...preferredCuisines.map((c) => `${c} inspired`),
          ...FLAVOR_PROFILES,
        ])
      : shuffleArray(FLAVOR_PROFILES);

  const angles: string[] = [];
  for (let i = 0; i < count; i++) {
    angles.push(`${styles[i % styles.length]} (${profiles[i % profiles.length]})`);
  }
  return angles;
}

function buildDemoRecipes(params: {
  count: number;
  servings: number;
  preferences: CookingPreferences;
  inventory: InventoryItemWithProduct[];
  excludeTitles: string[];
}): GeneratedRecipeDraft[] {
  const storeTag = params.preferences.preferredStores[0] || "Trader Joe's";
  const inventoryNames = params.inventory.map((i) => i.product.name.toLowerCase());
  const dietaryLower = params.preferences.dietaryPreferences.map((d) => d.toLowerCase());
  const isVegetarian = dietaryLower.some((d) => d.includes("vegetarian") || d.includes("vegan"));
  const isVegan = dietaryLower.some((d) => d.includes("vegan"));
  const disliked = params.preferences.dislikedIngredients.map((d) => d.toLowerCase().trim()).filter(Boolean);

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
          notes: "vegetable or chicken gyoza",
          category: "frozen",
          optional: false,
          rawText: "1 bag frozen dumplings",
        },
        {
          name: "Vegetable Broth",
          quantity: 4,
          unit: "cup",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "4 cups vegetable broth",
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
        "Bring broth and soy sauce to a simmer in a medium pot.",
        "Add frozen dumplings and simmer gently for 5 minutes until heated through.",
        "Drop in halved baby bok choy and simmer 2 more minutes until tender-crisp.",
        "Ladle into bowls and top with sliced green onions and chili onion crunch.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Super fast ${storeTag}-style meal with minimal cleanup and easy reheating.`,
      usesPantryItems: ["Frozen Dumplings", "Vegetable Broth"].filter((n) =>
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
    {
      title: "Thai Coconut Red Curry with Crispy Chickpeas & Broccoli",
      description:
        "Fragrant 20-minute red curry simmered in creamy coconut milk with tender broccoli and toasted chickpeas.",
      categories: ["Dinner", "Vegetarian", "Vegan", storeTag],
      servings: params.servings,
      prepMinutes: 8,
      cookMinutes: 16,
      ingredients: [
        {
          name: "Chickpeas",
          quantity: 1,
          unit: "can",
          notes: "drained and rinsed",
          category: "pantry_staples",
          optional: false,
          rawText: "1 can chickpeas, drained and rinsed",
        },
        {
          name: "Coconut Milk",
          quantity: 1,
          unit: "can",
          notes: "full-fat",
          category: "pantry_staples",
          optional: false,
          rawText: "1 can full-fat coconut milk",
        },
        {
          name: "Red Curry Paste",
          quantity: 2,
          unit: "tbsp",
          notes: null,
          category: "condiments",
          optional: false,
          rawText: "2 tbsp red curry paste",
        },
        {
          name: "Broccoli Florets",
          quantity: 3,
          unit: "cup",
          notes: null,
          category: "produce",
          optional: false,
          rawText: "3 cups broccoli florets",
        },
        {
          name: "Jasmine Rice",
          quantity: 1,
          unit: "cup",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "1 cup jasmine rice",
        },
        {
          name: "Lime",
          quantity: 1,
          unit: "piece",
          notes: "cut into wedges",
          category: "produce",
          optional: false,
          rawText: "1 lime, cut into wedges",
        },
      ],
      instructions: [
        "Cook jasmine rice according to package directions.",
        "Saute red curry paste in a skillet with a splash of coconut cream for 1 minute until fragrant.",
        "Pour in remaining coconut milk and chickpeas, simmering 6 minutes.",
        "Add broccoli florets and cook 4–5 minutes until bright green and tender-crisp.",
        "Finish with fresh lime juice and serve over warm jasmine rice.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Pantry-forward curry that reheats even better the next day for ${params.servings} meals.`,
      usesPantryItems: ["Chickpeas", "Coconut Milk", "Jasmine Rice"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Crispy Pesto Gnocchi with Blistered Cherry Tomatoes & White Beans",
      description:
        "Pan-seared gnocchi tossed with basil pesto, sweet burst tomatoes, and protein-packed cannellini beans.",
      categories: ["Dinner", "Quick", "Vegetarian", storeTag],
      servings: params.servings,
      prepMinutes: 5,
      cookMinutes: 15,
      ingredients: [
        {
          name: "Potato Gnocchi",
          quantity: 1,
          unit: "package",
          notes: "16 oz shelf-stable or frozen",
          category: "pantry_staples",
          optional: false,
          rawText: "1 package potato gnocchi",
        },
        {
          name: "Basil Pesto",
          quantity: 0.33,
          unit: "cup",
          notes: null,
          category: "condiments",
          optional: false,
          rawText: "1/3 cup basil pesto",
        },
        {
          name: "Cannellini Beans",
          quantity: 1,
          unit: "can",
          notes: "drained and rinsed",
          category: "pantry_staples",
          optional: false,
          rawText: "1 can cannellini beans, drained and rinsed",
        },
        {
          name: "Cherry Tomatoes",
          quantity: 1.5,
          unit: "cup",
          notes: "halved",
          category: "produce",
          optional: false,
          rawText: "1.5 cups cherry tomatoes, halved",
        },
        {
          name: "Baby Arugula",
          quantity: 2,
          unit: "cup",
          notes: null,
          category: "produce",
          optional: false,
          rawText: "2 cups baby arugula",
        },
      ],
      instructions: [
        "Pan-sear gnocchi in olive oil in a large nonstick skillet for 6–7 minutes until golden and crisp.",
        "Add cherry tomatoes and white beans; cook 3–4 minutes until tomatoes blister.",
        "Turn off the heat and toss with basil pesto and baby arugula until lightly wilted.",
        "Serve immediately with cracked black pepper.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `One-skillet 20-minute dinner with zero boiling and easy ${storeTag} finds.`,
      usesPantryItems: ["Basil Pesto", "Cannellini Beans", "Cherry Tomatoes"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Sesame Miso Glazed Eggplant & Edamame Rice Bowls",
      description:
        "Caramelized roasted eggplant and shelled edamame glazed in savory miso-ginger sauce over fluffy rice.",
      categories: ["Dinner", "Vegetarian", "Vegan", "Meal Prep", storeTag],
      servings: params.servings,
      prepMinutes: 10,
      cookMinutes: 22,
      ingredients: [
        {
          name: "Eggplant",
          quantity: 1,
          unit: "piece",
          notes: "cut into 1-inch cubes",
          category: "produce",
          optional: false,
          rawText: "1 eggplant, cubed",
        },
        {
          name: "Shelled Edamame",
          quantity: 1.5,
          unit: "cup",
          notes: "frozen, thawed",
          category: "frozen",
          optional: false,
          rawText: "1.5 cups shelled edamame",
        },
        {
          name: "White Miso Paste",
          quantity: 2,
          unit: "tbsp",
          notes: null,
          category: "condiments",
          optional: false,
          rawText: "2 tbsp white miso paste",
        },
        {
          name: "Sesame Oil",
          quantity: 1,
          unit: "tbsp",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "1 tbsp sesame oil",
        },
        {
          name: "Short Grain Rice",
          quantity: 1,
          unit: "cup",
          notes: null,
          category: "pantry_staples",
          optional: false,
          rawText: "1 cup short grain rice",
        },
        {
          name: "Cucumber",
          quantity: 1,
          unit: "piece",
          notes: "thinly sliced",
          category: "produce",
          optional: false,
          rawText: "1 cucumber, thinly sliced",
        },
      ],
      instructions: [
        "Preheat oven to 425°F (220°C). Whisk miso paste, sesame oil, 1 tbsp soy sauce, and 2 tbsp warm water.",
        "Toss cubed eggplant with half the glaze and roast 20 minutes until golden and tender.",
        "Warm edamame and cooked rice, then spoon into meal bowls.",
        "Top with roasted eggplant, crisp cucumber slices, and drizzle with remaining glaze.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Fresh Japanese-inspired plant-protein bowl with great texture for ${params.servings} meals.`,
      usesPantryItems: ["Shelled Edamame", "Sesame Oil", "Cucumber"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Spiced Red Lentil & Roasted Cauliflower Dal with Warm Naan",
      description:
        "Velvety spiced red lentil stew topped with golden roasted cauliflower and served with warm flatbread.",
      categories: ["Dinner", "Vegetarian", "Comfort Food", storeTag],
      servings: params.servings,
      prepMinutes: 10,
      cookMinutes: 25,
      ingredients: [
        {
          name: "Red Lentils",
          quantity: 1,
          unit: "cup",
          notes: "rinsed",
          category: "pantry_staples",
          optional: false,
          rawText: "1 cup red lentils, rinsed",
        },
        {
          name: "Cauliflower Florets",
          quantity: 3,
          unit: "cup",
          notes: null,
          category: "produce",
          optional: false,
          rawText: "3 cups cauliflower florets",
        },
        {
          name: "Diced Tomatoes",
          quantity: 1,
          unit: "can",
          notes: "14 oz",
          category: "pantry_staples",
          optional: false,
          rawText: "1 can diced tomatoes",
        },
        {
          name: "Yellow Onion",
          quantity: 1,
          unit: "piece",
          notes: "diced",
          category: "produce",
          optional: false,
          rawText: "1 yellow onion, diced",
        },
        {
          name: "Garam Masala",
          quantity: 2,
          unit: "tsp",
          notes: null,
          category: "spices",
          optional: false,
          rawText: "2 tsp garam masala",
        },
        {
          name: "Garlic Naan",
          quantity: 2,
          unit: "piece",
          notes: "frozen or bakery",
          category: "frozen",
          optional: false,
          rawText: "2 pieces garlic naan",
        },
      ],
      instructions: [
        "Roast cauliflower florets with olive oil, salt, and half the garam masala at 425°F for 18 minutes.",
        "Saute diced onion until soft, stir in remaining garam masala, then add red lentils, diced tomatoes, and 2.5 cups water.",
        "Simmer 18 minutes until lentils are thick and creamy.",
        "Top bowls of dal with roasted cauliflower and serve alongside warm garlic naan.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Budget-friendly, high-protein comfort meal built around pantry spices and lentils.`,
      usesPantryItems: ["Red Lentils", "Diced Tomatoes", "Garam Masala"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Mediterranean Halloumi & Roasted Pepper Pita Melts",
      description:
        "Golden seared halloumi cheese tucked into warm pita pockets with roasted red peppers, hummus, and crisp greens.",
      categories: ["Dinner", "Quick", "Vegetarian", storeTag],
      servings: params.servings,
      prepMinutes: 8,
      cookMinutes: 10,
      ingredients: [
        {
          name: "Halloumi Cheese",
          quantity: 8,
          unit: "oz",
          notes: "sliced 1/2-inch thick",
          category: "dairy",
          optional: false,
          rawText: "8 oz halloumi cheese, sliced",
        },
        {
          name: "Pita Bread",
          quantity: 2,
          unit: "piece",
          notes: "halved",
          category: "bakery",
          optional: false,
          rawText: "2 pita breads, halved",
        },
        {
          name: "Hummus",
          quantity: 0.5,
          unit: "cup",
          notes: null,
          category: "dairy",
          optional: false,
          rawText: "1/2 cup hummus",
        },
        {
          name: "Roasted Red Peppers",
          quantity: 0.75,
          unit: "cup",
          notes: "jarred, sliced",
          category: "condiments",
          optional: false,
          rawText: "3/4 cup jarred roasted red peppers",
        },
        {
          name: "Persian Cucumbers",
          quantity: 2,
          unit: "piece",
          notes: "diced",
          category: "produce",
          optional: false,
          rawText: "2 Persian cucumbers, diced",
        },
      ],
      instructions: [
        "Sear halloumi slices in a dry nonstick skillet over medium-high heat for 2 minutes per side until deeply golden.",
        "Warm pita halves in a toaster or skillet until pliable.",
        "Spread hummus generously inside each pita pocket.",
        "Stuff with warm halloumi, roasted red peppers, diced cucumber, and a squeeze of lemon.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Zero-fuss 18-minute handheld dinner with savory seared cheese and fresh crunch.`,
      usesPantryItems: ["Hummus", "Pita Bread", "Persian Cucumbers"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
    {
      title: "Gochujang Mushroom & Sweet Potato Lettuce Wraps",
      description:
        "Caramelized roasted sweet potatoes and savory shiitake mushrooms tossed in smoky-sweet gochujang glaze.",
      categories: ["Dinner", "Vegetarian", "Vegan", storeTag],
      servings: params.servings,
      prepMinutes: 10,
      cookMinutes: 20,
      ingredients: [
        {
          name: "Sweet Potatoes",
          quantity: 2,
          unit: "piece",
          notes: "peeled and small-diced",
          category: "produce",
          optional: false,
          rawText: "2 sweet potatoes, diced",
        },
        {
          name: "Cremini Mushrooms",
          quantity: 8,
          unit: "oz",
          notes: "sliced",
          category: "produce",
          optional: false,
          rawText: "8 oz cremini mushrooms, sliced",
        },
        {
          name: "Gochujang Paste",
          quantity: 1.5,
          unit: "tbsp",
          notes: null,
          category: "condiments",
          optional: false,
          rawText: "1.5 tbsp gochujang paste",
        },
        {
          name: "Butter Lettuce",
          quantity: 1,
          unit: "head",
          notes: "leaves separated",
          category: "produce",
          optional: false,
          rawText: "1 head butter lettuce",
        },
        {
          name: "Green Onions",
          quantity: 3,
          unit: "stalk",
          notes: "sliced",
          category: "produce",
          optional: false,
          rawText: "3 green onions, sliced",
        },
      ],
      instructions: [
        "Roast diced sweet potatoes at 425°F for 18 minutes until crisp on the edges.",
        "Saute sliced mushrooms in a hot skillet until browned, then stir in gochujang diluted with 2 tbsp water.",
        "Toss roasted sweet potatoes into the glazed mushrooms.",
        "Spoon into crisp butter lettuce cups and top with sliced green onions.",
      ],
      sourceType: "ai_generated",
      sourceUrl: null,
      sourceName: `${storeTag} AI Chef`,
      whyThisFits: `Bold Korean-inspired flavor combo that breaks out of standard pasta/rice routines.`,
      usesPantryItems: ["Sweet Potatoes", "Cremini Mushrooms", "Green Onions"].filter((n) =>
        inventoryNames.some((inv) => inv.includes(n.toLowerCase()))
      ),
    },
  ];

  // Respect dietary & dislike preferences
  let compatible = pool.filter((recipe) => {
    if (isVegetarian && recipe.ingredients.some((i) => i.category === "meat_seafood")) {
      return false;
    }
    if (isVegan && recipe.ingredients.some((i) => i.category === "dairy")) {
      return false;
    }
    if (
      disliked.length > 0 &&
      recipe.ingredients.some((i) => {
        const lower = `${i.name} ${i.rawText}`.toLowerCase();
        return disliked.some((bad) => lower.includes(bad));
      })
    ) {
      return false;
    }
    return true;
  });

  if (compatible.length === 0) {
    compatible = pool;
  }

  const available = shuffleArray(
    compatible.filter((r) => !params.excludeTitles.some((ex) => isTooSimilarRecipeTitle(r.title, ex)))
  );

  if (available.length >= params.count) {
    return available.slice(0, params.count);
  }

  // If the entire demo pool has been seen, return whatever unseen recipes remain first,
  // then fill from shuffled remaining compatible recipes not in the immediate front exclusions.
  const selected = [...available];
  const remainder = shuffleArray(
    compatible.filter((r) => !selected.some((s) => s.title === r.title))
  );
  for (const candidate of remainder) {
    if (selected.length >= params.count) break;
    selected.push(candidate);
  }
  return selected.slice(0, params.count);
}

function parseGeminiDrafts(
  rawRecipes: Array<Partial<GeneratedRecipeDraft>> | undefined,
  servings: number,
  storeLabel: string
): GeneratedRecipeDraft[] {
  return (rawRecipes ?? [])
    .filter((r) => r && r.title && r.title.trim())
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
}

export async function generatePersonalizedRecipes(params: {
  request: RecipeGenerationRequest;
  preferences: CookingPreferences;
  inventory: InventoryItemWithProduct[];
  existingRecipes: Recipe[];
  fetchImpl?: typeof fetch;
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

  // Put request-level exclusions (recently seen/swapped drafts in this session) FIRST
  // so they are never truncated before older saved recipes.
  const excludeTitles = deduplicateExcludeTitles(
    [
      ...(params.request.excludeTitles ?? []),
      ...params.existingRecipes.map((r) => r.title),
    ],
    60
  );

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

  const fetchFn = params.fetchImpl ?? fetch;
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const model = getGeminiModel();

  const activeInventory = params.inventory.filter(
    (i) => i.quantity > 0 && i.freshnessStatus !== "expired"
  );
  const expiringItems = activeInventory.filter(
    (i) => i.freshnessStatus === "urgent" || i.freshnessStatus === "soon"
  );
  const nonExpiringItems = activeInventory.filter(
    (i) => i.freshnessStatus !== "urgent" && i.freshnessStatus !== "soon"
  );

  // Shuffle non-expiring inventory order on each request so the LLM doesn't fixate
  // on the exact same top few items every time the user swaps or regenerates.
  const orderedInventory = [...expiringItems, ...shuffleArray(nonExpiringItems)].slice(0, 70);
  const pantrySummary = orderedInventory.map((i) => ({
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

  const storeLabel = preferredStores[0] ? `${preferredStores[0]} AI Chef` : "Gemini AI Chef";

  async function requestGeminiBatch(opts: {
    batchCount: number;
    avoidTitles: string[];
    temperature: number;
    retryWarning?: string;
  }): Promise<GeneratedRecipeDraft[]> {
    const angles = pickCulinaryAngles(opts.batchCount, params.preferences);
    const variationToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

    const prompt = `You are a practical, creative personal meal-planning chef inside a user's Digital Pantry app.
Generate exactly ${opts.batchCount} distinct, delicious, realistic home-cooking ${
      opts.batchCount === 1 ? "recipe" : "recipes"
    }, each scaled to ${servings} ${servings === 1 ? "serving" : "servings"}.
Freshness & Variety Seed: ${variationToken}

User's Cooking Profile:
- Preferred grocery store(s): ${
      preferredStores.length > 0 ? preferredStores.join(", ") : "Any standard US grocery store"
    }
- Typical routine: cooks ${params.preferences.cookSessionsPerWeek}x/week, ${
      params.preferences.mealsPerSession
    } meals per session
- Dietary preferences: ${
      params.preferences.dietaryPreferences.length > 0
        ? params.preferences.dietaryPreferences.join(", ")
        : "None specified"
    }
- Disliked / avoid ingredients: ${
      params.preferences.dislikedIngredients.length > 0
        ? params.preferences.dislikedIngredients.join(", ")
        : "None"
    }
- Favorite cuisines: ${
      params.preferences.cuisinePreferences.length > 0
        ? params.preferences.cuisinePreferences.join(", ")
        : "Open to variety"
    }
- Max cook time preference: ${
      params.preferences.maxCookMinutes ? `${params.preferences.maxCookMinutes} minutes` : "Flexible"
    }
- Personal notes: ${params.preferences.customNotes || "None"}

This week's specific request:
- Number of recipes requested right now: ${opts.batchCount}
- Servings per recipe: ${servings}
- Extra request / mood: ${
      params.request.prompt?.trim() || "No extra constraints — surprise me with genuinely fresh weeknight meals!"
    }
- Suggested fresh culinary direction(s) (follow unless the extra request asks for a specific dish): ${angles.join("; ")}
- Use existing pantry items: ${
      usePantry
        ? "YES — draw inspiration from a few items they already have, without feeling forced to use the exact same main ingredient every time."
        : "NO — feel free to suggest anything regardless of current pantry."
    }
- Prioritize expiring-soon items: ${
      prioritizeExpiring && expiringItems.length > 0
        ? `YES — try to work in at least one of: ${expiringItems
            .map((i) => `${i.product.name} (${i.daysUntilExpiration ?? 0}d left)`)
            .join(", ")}`
        : "Not required"
    }

Current Active Pantry / Fridge / Freezer Inventory:
${usePantry ? JSON.stringify(pantrySummary) : "[]"}

DO NOT REPEAT OR CLOSELY RESEMBLE ANY OF THESE PREVIOUSLY SEEN / SAVED RECIPES:
${JSON.stringify(opts.avoidTitles)}
${opts.retryWarning ? `\nCRITICAL RETRY INSTRUCTION:\n${opts.retryWarning}\n` : ""}
Strict Rules:
1. Return EXACTLY ${opts.batchCount} recipes in "recipes".
2. NEVER return any recipe whose title OR core dish concept repeats or lightly renames anything in the DO NOT REPEAT list (e.g., do not rename "Tofu Peanut Noodle Bowl" to "Crispy Peanut Tofu Noodles" or "Black Bean Quinoa Chili" to "Quinoa & Black Bean Chili Bowl"). Invent genuinely NEW dishes with different base ingredients, sauces, and cooking styles.
3. If returning multiple recipes, make each one a clearly different dish format and flavor profile.
4. If preferred store includes Trader Joe's (or another specific store), design ingredients that are easy to buy at that store (and avoid obscure specialty items they don't carry).
5. Strictly respect dietary preferences and never include any disliked/avoided ingredients.
6. Make ingredients cleanly structured so the app can cross-check them against the user's pantry and generate a grocery list:
   - "name": clean canonical ingredient name matching pantry names when using pantry items (e.g. "Baby Spinach", "Chicken Breast")
   - "quantity": numeric amount (e.g. 1.5) or null
   - "unit": clean standard unit (e.g. "cup", "lb", "oz", "tbsp", "tsp", "clove", "can", "bag", "piece") or null
   - "notes": prep instructions (e.g. "diced", "rinsed") or null
   - "category": grocery aisle category
   - "optional": boolean
   - "rawText": readable ingredient line (e.g. "1 lb chicken breast, diced")
7. Include 2-4 useful categories per recipe (include the preferred store name if tailored to it, e.g. "Trader Joe's", plus tags like "Dinner", "Weeknight", "High Protein", "Quick").
8. Include a short, specific 1-sentence "whyThisFits" explaining why this recipe fits their week/store/pantry, and list any pantry item names used in "usesPantryItems".`;

    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: opts.temperature,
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

    return parseGeminiDrafts(parsed.recipes, servings, storeLabel);
  }

  const firstAttempt = await requestGeminiBatch({
    batchCount: count,
    avoidTitles: excludeTitles,
    temperature: 0.95,
  });

  const { unique: accepted, rejectedTitles } = filterUniqueRecipeDrafts(firstAttempt, excludeTitles);

  if (accepted.length < count) {
    const remaining = count - accepted.length;
    const retryAvoid = deduplicateExcludeTitles(
      [...rejectedTitles, ...accepted.map((r) => r.title), ...excludeTitles],
      70
    );
    const retryWarning =
      rejectedTitles.length > 0
        ? `Your previous response repeated or was too similar to excluded recipes (${rejectedTitles.join(
            ", "
          )}). You MUST generate ${remaining} completely different ${
            remaining === 1 ? "dish" : "dishes"
          } using a different cuisine, protein/main base, and cooking method.`
        : `Generate ${remaining} completely different ${
            remaining === 1 ? "recipe" : "recipes"
          } distinct from everything in the avoid list.`;

    try {
      const retryAttempt = await requestGeminiBatch({
        batchCount: remaining,
        avoidTitles: retryAvoid,
        temperature: 1.0,
        retryWarning,
      });
      const { unique: retryUnique } = filterUniqueRecipeDrafts(retryAttempt, [
        ...excludeTitles,
        ...accepted.map((r) => r.title),
      ]);
      accepted.push(...retryUnique);

      // If retry still only returned loosely similar items and we have 0 accepted,
      // prefer retry's output over failing completely.
      if (accepted.length === 0 && retryAttempt.length > 0) {
        accepted.push(...retryAttempt);
      }
    } catch {
      // Non-fatal if we already have at least one unique recipe from attempt 1
    }
  }

  const finalDrafts =
    accepted.length > 0 ? accepted.slice(0, count) : firstAttempt.slice(0, count);

  if (finalDrafts.length === 0) {
    throw new Error("Could not generate recipes. Please try again.");
  }

  return { recipes: finalDrafts, mode: "gemini" };
}
