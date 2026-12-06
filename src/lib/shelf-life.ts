import type {
  ExpirationSource,
  FreshnessStatus,
  ProductCategory,
  ShelfLifeRules,
  ShelfLifeSuggestion,
  StorageLocation,
} from "./types.ts";

interface ShelfLifePreset extends ShelfLifeRules {
  name: string;
  keywords: string[];
}

/**
 * Built-in USDA-inspired shelf-life knowledge base.
 * Used to infer sensible defaults when an item is added for the first time.
 * Once saved into the user's `products` table, any tweaks are remembered.
 */
const SHELF_LIFE_PRESETS: ShelfLifePreset[] = [
  // Dairy & Plant Milks
  {
    name: "Oat Milk",
    keywords: ["oat milk", "oatmilk", "almond milk", "soy milk", "plant milk"],
    category: "beverages",
    defaultLocation: "fridge",
    defaultUnit: "carton",
    pantryDays: 90,
    fridgeDays: 21,
    freezerDays: 90,
    openedPantryDays: null,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  {
    name: "Milk",
    keywords: ["whole milk", "skim milk", "2% milk", "milk", "half and half", "heavy cream"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "carton",
    pantryDays: null,
    fridgeDays: 10,
    freezerDays: 90,
    openedPantryDays: null,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  {
    name: "Eggs",
    keywords: ["eggs", "egg", "pasture raised eggs"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "dozen",
    pantryDays: null,
    fridgeDays: 28,
    freezerDays: null,
    openedPantryDays: null,
    openedFridgeDays: 28,
    refrigerateAfterOpening: true,
  },
  {
    name: "Greek Yogurt",
    keywords: ["greek yogurt", "yogurt", "skyr", "kefir"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "tub",
    pantryDays: null,
    fridgeDays: 14,
    freezerDays: 60,
    openedPantryDays: null,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  {
    name: "Butter",
    keywords: ["butter", "unsalted butter", "salted butter"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: 3,
    fridgeDays: 60,
    freezerDays: 270,
    openedPantryDays: 2,
    openedFridgeDays: 30,
    refrigerateAfterOpening: true,
  },
  {
    name: "Cheddar Cheese",
    keywords: ["cheddar", "parmesan", "mozzarella", "swiss", "cheese", "feta", "brie"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 35,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 14,
    refrigerateAfterOpening: true,
  },
  {
    name: "Hummus",
    keywords: ["hummus", "tzatziki", "guacamole", "dip"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "tub",
    pantryDays: null,
    fridgeDays: 14,
    freezerDays: 90,
    openedPantryDays: null,
    openedFridgeDays: 5,
    refrigerateAfterOpening: true,
  },
  {
    name: "Tofu",
    keywords: ["tofu", "tempeh"],
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 21,
    freezerDays: 150,
    openedPantryDays: null,
    openedFridgeDays: 4,
    refrigerateAfterOpening: true,
  },

  // Meat & Seafood
  {
    name: "Chicken Breast",
    keywords: ["chicken", "chicken breast", "chicken thigh", "turkey", "poultry"],
    category: "meat_seafood",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 2,
    freezerDays: 270,
    openedPantryDays: null,
    openedFridgeDays: 2,
    refrigerateAfterOpening: true,
  },
  {
    name: "Ground Beef",
    keywords: ["ground beef", "beef", "steak", "pork", "bacon", "sausage"],
    category: "meat_seafood",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 3,
    freezerDays: 120,
    openedPantryDays: null,
    openedFridgeDays: 2,
    refrigerateAfterOpening: true,
  },
  {
    name: "Salmon",
    keywords: ["salmon", "fish", "shrimp", "cod", "tilapia", "seafood"],
    category: "meat_seafood",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 2,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 2,
    refrigerateAfterOpening: true,
  },

  // Produce
  {
    name: "Baby Spinach",
    keywords: ["spinach", "arugula", "kale", "lettuce", "salad", "greens", "spring mix"],
    category: "produce",
    defaultLocation: "fridge",
    defaultUnit: "bag",
    pantryDays: null,
    fridgeDays: 7,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 4,
    refrigerateAfterOpening: true,
  },
  {
    name: "Strawberries",
    keywords: ["strawberries", "blueberries", "raspberries", "blackberries", "berries"],
    category: "produce",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: 1,
    fridgeDays: 5,
    freezerDays: 240,
    openedPantryDays: 1,
    openedFridgeDays: 4,
    refrigerateAfterOpening: true,
  },
  {
    name: "Avocados",
    keywords: ["avocado", "avocados"],
    category: "produce",
    defaultLocation: "pantry",
    defaultUnit: "count",
    pantryDays: 5,
    fridgeDays: 10,
    freezerDays: 90,
    openedPantryDays: 1,
    openedFridgeDays: 2,
    refrigerateAfterOpening: true,
  },
  {
    name: "Bananas",
    keywords: ["banana", "bananas"],
    category: "produce",
    defaultLocation: "pantry",
    defaultUnit: "bunch",
    pantryDays: 5,
    fridgeDays: 7,
    freezerDays: 90,
    openedPantryDays: 3,
    openedFridgeDays: 5,
    refrigerateAfterOpening: false,
  },
  {
    name: "Apples",
    keywords: ["apple", "apples", "pear", "pears", "orange", "oranges", "lemon", "lime"],
    category: "produce",
    defaultLocation: "fridge",
    defaultUnit: "count",
    pantryDays: 7,
    fridgeDays: 28,
    freezerDays: 180,
    openedPantryDays: 3,
    openedFridgeDays: 14,
    refrigerateAfterOpening: true,
  },
  {
    name: "Carrots",
    keywords: ["carrots", "celery", "broccoli", "bell pepper", "cucumber", "zucchini", "mushrooms"],
    category: "produce",
    defaultLocation: "fridge",
    defaultUnit: "bag",
    pantryDays: 3,
    fridgeDays: 14,
    freezerDays: 240,
    openedPantryDays: 2,
    openedFridgeDays: 10,
    refrigerateAfterOpening: true,
  },
  {
    name: "Onions",
    keywords: ["onion", "onions", "garlic", "potato", "potatoes", "sweet potato"],
    category: "produce",
    defaultLocation: "pantry",
    defaultUnit: "bag",
    pantryDays: 30,
    fridgeDays: 45,
    freezerDays: 180,
    openedPantryDays: 14,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  {
    name: "Tomatoes",
    keywords: ["tomato", "tomatoes", "cherry tomatoes"],
    category: "produce",
    defaultLocation: "pantry",
    defaultUnit: "pack",
    pantryDays: 6,
    fridgeDays: 10,
    freezerDays: 180,
    openedPantryDays: 2,
    openedFridgeDays: 5,
    refrigerateAfterOpening: true,
  },

  // Bakery
  {
    name: "Sourdough Bread",
    keywords: ["bread", "sourdough", "bagel", "bagels", "tortilla", "tortillas", "naan", "buns"],
    category: "bakery",
    defaultLocation: "pantry",
    defaultUnit: "loaf",
    pantryDays: 5,
    fridgeDays: 14,
    freezerDays: 90,
    openedPantryDays: 4,
    openedFridgeDays: 10,
    refrigerateAfterOpening: false,
  },

  // Condiments & Sauces (classic refrigerate-after-opening items!)
  {
    name: "Pasta Sauce",
    keywords: ["pasta sauce", "marinara", "tomato sauce", "alfredo", "pesto"],
    category: "condiments",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 5,
    refrigerateAfterOpening: true,
  },
  {
    name: "Salsa",
    keywords: ["salsa", "pico de gallo", "chutney"],
    category: "condiments",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: 60,
    openedPantryDays: null,
    openedFridgeDays: 14,
    refrigerateAfterOpening: true,
  },
  {
    name: "Chicken Broth",
    keywords: ["broth", "stock", "chicken broth", "vegetable broth", "coconut milk"],
    category: "pantry_staples",
    defaultLocation: "pantry",
    defaultUnit: "carton",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 4,
    refrigerateAfterOpening: true,
  },
  {
    name: "Soy Sauce",
    keywords: ["soy sauce", "tamari", "fish sauce", "worcestershire", "hot sauce", "sriracha"],
    category: "condiments",
    defaultLocation: "pantry",
    defaultUnit: "bottle",
    pantryDays: 730,
    fridgeDays: 730,
    freezerDays: null,
    openedPantryDays: 180,
    openedFridgeDays: 365,
    refrigerateAfterOpening: true,
  },
  {
    name: "Jam",
    keywords: ["jam", "jelly", "preserves", "maple syrup", "ketchup", "mustard", "mayo", "mayonnaise", "salad dressing"],
    category: "condiments",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: null,
    openedPantryDays: null,
    openedFridgeDays: 90,
    refrigerateAfterOpening: true,
  },
  {
    name: "Peanut Butter",
    keywords: ["peanut butter", "almond butter", "tahini", "nutella"],
    category: "condiments",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 270,
    fridgeDays: 365,
    freezerDays: null,
    openedPantryDays: 90,
    openedFridgeDays: 180,
    refrigerateAfterOpening: false,
  },
  {
    name: "Olive Oil",
    keywords: ["olive oil", "avocado oil", "sesame oil", "cooking oil", "vinegar"],
    category: "pantry_staples",
    defaultLocation: "pantry",
    defaultUnit: "bottle",
    pantryDays: 540,
    fridgeDays: 540,
    freezerDays: null,
    openedPantryDays: 180,
    openedFridgeDays: 180,
    refrigerateAfterOpening: false,
  },

  // Pantry Staples
  {
    name: "Pasta",
    keywords: ["pasta", "spaghetti", "penne", "noodles", "ramen", "macaroni"],
    category: "pantry_staples",
    defaultLocation: "pantry",
    defaultUnit: "box",
    pantryDays: 730,
    fridgeDays: 730,
    freezerDays: null,
    openedPantryDays: 365,
    openedFridgeDays: 365,
    refrigerateAfterOpening: false,
  },
  {
    name: "Rice",
    keywords: ["rice", "jasmine rice", "basmati", "quinoa", "oats", "oatmeal", "lentils", "flour"],
    category: "pantry_staples",
    defaultLocation: "pantry",
    defaultUnit: "bag",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: 365,
    openedPantryDays: 180,
    openedFridgeDays: 180,
    refrigerateAfterOpening: false,
  },
  {
    name: "Black Beans",
    keywords: ["beans", "black beans", "chickpeas", "garbanzo", "canned tomatoes", "tuna", "soup"],
    category: "pantry_staples",
    defaultLocation: "pantry",
    defaultUnit: "can",
    pantryDays: 730,
    fridgeDays: 730,
    freezerDays: null,
    openedPantryDays: null,
    openedFridgeDays: 4,
    refrigerateAfterOpening: true,
  },
  {
    name: "Coffee Beans",
    keywords: ["coffee", "coffee beans", "ground coffee", "tea", "matcha"],
    category: "beverages",
    defaultLocation: "pantry",
    defaultUnit: "bag",
    pantryDays: 180,
    fridgeDays: 180,
    freezerDays: 180,
    openedPantryDays: 30,
    openedFridgeDays: 30,
    refrigerateAfterOpening: false,
  },
  {
    name: "Orange Juice",
    keywords: ["orange juice", "apple juice", "juice", "cold brew", "iced coffee", "kombucha"],
    category: "beverages",
    defaultLocation: "fridge",
    defaultUnit: "bottle",
    pantryDays: null,
    fridgeDays: 21,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  {
    name: "Frozen Dumplings",
    keywords: ["frozen", "dumplings", "ice cream", "frozen pizza", "edamame", "frozen berries", "frozen peas", "waffles"],
    category: "frozen",
    defaultLocation: "freezer",
    defaultUnit: "bag",
    pantryDays: null,
    fridgeDays: 2,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 2,
    refrigerateAfterOpening: false,
  },
  {
    name: "Tortilla Chips",
    keywords: ["chips", "crackers", "pretzels", "granola", "cereal", "cookies", "nuts", "almonds", "popcorn"],
    category: "snacks",
    defaultLocation: "pantry",
    defaultUnit: "bag",
    pantryDays: 120,
    fridgeDays: 120,
    freezerDays: 180,
    openedPantryDays: 14,
    openedFridgeDays: 21,
    refrigerateAfterOpening: false,
  },

  // Spices & Seasonings
  {
    name: "Kosher Salt",
    keywords: [
      "salt",
      "kosher salt",
      "sea salt",
      "table salt",
      "flaky salt",
      "maldon",
      "himalayan salt",
      "msg",
      "baking soda",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "box",
    pantryDays: null,
    fridgeDays: null,
    freezerDays: null,
    openedPantryDays: null,
    openedFridgeDays: null,
    refrigerateAfterOpening: false,
  },
  {
    name: "Black Peppercorns",
    keywords: [
      "black pepper",
      "peppercorns",
      "black peppercorns",
      "white pepper",
      "cracked pepper",
      "peppercorn",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 1460,
    fridgeDays: 1460,
    freezerDays: null,
    openedPantryDays: 1095,
    openedFridgeDays: 1095,
    refrigerateAfterOpening: false,
  },
  {
    name: "Whole Spices",
    keywords: [
      "cumin seeds",
      "coriander seeds",
      "mustard seeds",
      "fennel seeds",
      "caraway seeds",
      "cardamom pods",
      "green cardamom",
      "whole cloves",
      "cloves",
      "star anise",
      "cinnamon sticks",
      "bay leaves",
      "bay leaf",
      "whole nutmeg",
      "juniper berries",
      "sichuan peppercorns",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 1460,
    fridgeDays: 1460,
    freezerDays: null,
    openedPantryDays: 1095,
    openedFridgeDays: 1095,
    refrigerateAfterOpening: false,
  },
  {
    name: "Ground Cumin",
    keywords: [
      "cumin",
      "ground cumin",
      "coriander",
      "ground coriander",
      "turmeric",
      "ground turmeric",
      "paprika",
      "smoked paprika",
      "sweet paprika",
      "cayenne",
      "cayenne pepper",
      "chili powder",
      "ancho chili",
      "chipotle powder",
      "curry powder",
      "garam masala",
      "chaat masala",
      "ground ginger",
      "ginger powder",
      "mustard powder",
      "dry mustard",
      "sumac",
      "za'atar",
      "zaatar",
      "ras el hanout",
      "chinese five spice",
      "five spice",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 1095,
    fridgeDays: 1095,
    freezerDays: null,
    openedPantryDays: 730,
    openedFridgeDays: 730,
    refrigerateAfterOpening: false,
  },
  {
    name: "Garlic Powder",
    keywords: [
      "garlic powder",
      "granulated garlic",
      "garlic salt",
      "onion powder",
      "granulated onion",
      "onion salt",
      "celery salt",
      "seasoned salt",
      "lemon pepper",
      "cajun seasoning",
      "taco seasoning",
      "italian seasoning",
      "everything bagel seasoning",
      "old bay",
      "ranch seasoning",
      "poultry seasoning",
      "steak seasoning",
      "bbq rub",
      "seasoning",
      "spice blend",
      "furikake",
      "tajin",
      "tajín",
      "shichimi togarashi",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 1095,
    fridgeDays: 1095,
    freezerDays: null,
    openedPantryDays: 730,
    openedFridgeDays: 730,
    refrigerateAfterOpening: false,
  },
  {
    name: "Ground Cinnamon",
    keywords: [
      "cinnamon",
      "ground cinnamon",
      "nutmeg",
      "ground nutmeg",
      "allspice",
      "ground cloves",
      "ground cardamom",
      "pumpkin pie spice",
      "apple pie spice",
      "vanilla extract",
      "almond extract",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 1095,
    fridgeDays: 1095,
    freezerDays: null,
    openedPantryDays: 730,
    openedFridgeDays: 730,
    refrigerateAfterOpening: false,
  },
  {
    name: "Dried Oregano",
    keywords: [
      "dried oregano",
      "oregano",
      "dried thyme",
      "thyme",
      "dried basil",
      "dried rosemary",
      "rosemary",
      "dried parsley",
      "dried dill",
      "dried sage",
      "dried mint",
      "dried tarragon",
      "herbes de provence",
      "marjoram",
      "red pepper flakes",
      "crushed red pepper",
      "chili flakes",
      "aleppo pepper",
      "gochugaru",
    ],
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 730,
    fridgeDays: 730,
    freezerDays: null,
    openedPantryDays: 365,
    openedFridgeDays: 365,
    refrigerateAfterOpening: false,
  },
];

export const CATEGORY_FALLBACK_RULES: Record<ProductCategory, ShelfLifeRules> = {
  produce: {
    category: "produce",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: 4,
    fridgeDays: 7,
    freezerDays: 180,
    openedPantryDays: 1,
    openedFridgeDays: 4,
    refrigerateAfterOpening: true,
  },
  dairy: {
    category: "dairy",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 14,
    freezerDays: 90,
    openedPantryDays: null,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  meat_seafood: {
    category: "meat_seafood",
    defaultLocation: "fridge",
    defaultUnit: "pack",
    pantryDays: null,
    fridgeDays: 3,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 2,
    refrigerateAfterOpening: true,
  },
  bakery: {
    category: "bakery",
    defaultLocation: "pantry",
    defaultUnit: "loaf",
    pantryDays: 5,
    fridgeDays: 14,
    freezerDays: 90,
    openedPantryDays: 4,
    openedFridgeDays: 10,
    refrigerateAfterOpening: false,
  },
  pantry_staples: {
    category: "pantry_staples",
    defaultLocation: "pantry",
    defaultUnit: "item",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: 365,
    openedPantryDays: 90,
    openedFridgeDays: 14,
    refrigerateAfterOpening: false,
  },
  spices: {
    category: "spices",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 730,
    fridgeDays: 730,
    freezerDays: null,
    openedPantryDays: 365,
    openedFridgeDays: 365,
    refrigerateAfterOpening: false,
  },
  beverages: {
    category: "beverages",
    defaultLocation: "fridge",
    defaultUnit: "bottle",
    pantryDays: 180,
    fridgeDays: 30,
    freezerDays: 180,
    openedPantryDays: 2,
    openedFridgeDays: 7,
    refrigerateAfterOpening: true,
  },
  condiments: {
    category: "condiments",
    defaultLocation: "pantry",
    defaultUnit: "jar",
    pantryDays: 365,
    fridgeDays: 365,
    freezerDays: null,
    openedPantryDays: 30,
    openedFridgeDays: 60,
    refrigerateAfterOpening: true,
  },
  frozen: {
    category: "frozen",
    defaultLocation: "freezer",
    defaultUnit: "bag",
    pantryDays: null,
    fridgeDays: 3,
    freezerDays: 180,
    openedPantryDays: null,
    openedFridgeDays: 2,
    refrigerateAfterOpening: false,
  },
  snacks: {
    category: "snacks",
    defaultLocation: "pantry",
    defaultUnit: "bag",
    pantryDays: 120,
    fridgeDays: 120,
    freezerDays: 180,
    openedPantryDays: 14,
    openedFridgeDays: 21,
    refrigerateAfterOpening: false,
  },
  other: {
    category: "other",
    defaultLocation: "pantry",
    defaultUnit: "item",
    pantryDays: 90,
    fridgeDays: 14,
    freezerDays: 180,
    openedPantryDays: 14,
    openedFridgeDays: 7,
    refrigerateAfterOpening: false,
  },
};

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function todayIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function diffDays(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function earlierDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

export function getFreshnessStatus(
  effectiveExpirationDate: string | null,
  referenceDate: string = todayIsoDate()
): { daysUntilExpiration: number | null; freshnessStatus: FreshnessStatus } {
  if (!effectiveExpirationDate) {
    return { daysUntilExpiration: null, freshnessStatus: "no_date" };
  }
  const days = diffDays(referenceDate, effectiveExpirationDate);
  if (days < 0) return { daysUntilExpiration: days, freshnessStatus: "expired" };
  if (days <= 3) return { daysUntilExpiration: days, freshnessStatus: "urgent" };
  if (days <= 7) return { daysUntilExpiration: days, freshnessStatus: "soon" };
  return { daysUntilExpiration: days, freshnessStatus: "fresh" };
}

/**
 * Infer shelf-life rules from a free-text item name using built-in presets,
 * falling back to category defaults.
 */
export function inferShelfLifeFromName(
  name: string,
  fallbackCategory: ProductCategory = "other"
): ShelfLifeSuggestion {
  const normalized = normalizeName(name);
  if (normalized) {
    // Score exact keyword hits and substring matches, favoring longer/more specific keywords
    let bestPreset: ShelfLifePreset | null = null;
    let bestScore = 0;

    for (const preset of SHELF_LIFE_PRESETS) {
      for (const kw of preset.keywords) {
        if (normalized === kw) {
          const score = 1000 + kw.length;
          if (score > bestScore) {
            bestScore = score;
            bestPreset = preset;
          }
        } else if (normalized.includes(kw)) {
          const score = 100 + kw.length;
          if (score > bestScore) {
            bestScore = score;
            bestPreset = preset;
          }
        } else if (kw.includes(normalized) && normalized.length >= 3) {
          const score = 50 + normalized.length;
          if (score > bestScore) {
            bestScore = score;
            bestPreset = preset;
          }
        }
      }
    }

    if (bestPreset) {
      const { name: matchedName, keywords: _kw, ...rules } = bestPreset;
      return {
        ...rules,
        matchedName,
        source: "preset",
      };
    }
  }

  return {
    ...CATEGORY_FALLBACK_RULES[fallbackCategory],
    matchedName: name.trim() || "New Item",
    source: "category_fallback",
  };
}

export function searchBuiltInPresets(query: string, limit = 5): ShelfLifeSuggestion[] {
  const normalized = normalizeName(query);
  if (!normalized) return [];

  const matches: { score: number; preset: ShelfLifePreset }[] = [];
  for (const preset of SHELF_LIFE_PRESETS) {
    const presetNorm = normalizeName(preset.name);
    let score = 0;
    if (presetNorm.startsWith(normalized)) {
      score = 200;
    } else if (presetNorm.includes(normalized)) {
      score = 150;
    } else {
      for (const kw of preset.keywords) {
        if (kw.startsWith(normalized)) {
          score = Math.max(score, 130);
        } else if (kw.includes(normalized) || normalized.includes(kw)) {
          score = Math.max(score, 100);
        }
      }
    }
    if (score > 0) {
      matches.push({ score, preset });
    }
  }

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ preset }) => {
      const { name: matchedName, keywords: _kw, ...rules } = preset;
      return {
        ...rules,
        matchedName,
        source: "preset" as const,
      };
    });
}

function getDurationForState(
  rules: ShelfLifeRules,
  location: StorageLocation,
  isOpened: boolean
): number | null {
  if (location === "freezer") {
    return rules.freezerDays ?? 180;
  }
  if (location === "fridge") {
    if (isOpened) {
      return rules.openedFridgeDays ?? rules.fridgeDays ?? 7;
    }
    return rules.fridgeDays ?? rules.openedFridgeDays ?? 14;
  }
  // pantry
  if (isOpened) {
    return rules.openedPantryDays ?? rules.pantryDays ?? null;
  }
  return rules.pantryDays ?? null;
}

/**
 * Compute initial effective expiration when adding an inventory item.
 */
export function computeInitialExpiration(params: {
  rules: ShelfLifeRules;
  location: StorageLocation;
  isOpened: boolean;
  addedAt: string;
  openedAt: string | null;
  printedExpirationDate: string | null;
}): { effectiveExpirationDate: string | null; expirationSource: ExpirationSource } {
  const { rules, location, isOpened, addedAt, openedAt, printedExpirationDate } = params;

  if (location === "freezer") {
    if (printedExpirationDate) {
      return { effectiveExpirationDate: printedExpirationDate, expirationSource: "printed" };
    }
    const days = getDurationForState(rules, "freezer", isOpened);
    return {
      effectiveExpirationDate: days !== null ? addDays(addedAt, days) : null,
      expirationSource: days !== null ? "frozen_rule" : "inferred",
    };
  }

  if (isOpened) {
    const baseDate = openedAt ?? addedAt;
    const openedDays = getDurationForState(rules, location, true);
    const openedExp = openedDays !== null ? addDays(baseDate, openedDays) : null;
    const effective = earlierDate(printedExpirationDate, openedExp);
    if (!effective) {
      return { effectiveExpirationDate: null, expirationSource: "inferred" };
    }
    const source: ExpirationSource =
      printedExpirationDate && effective === printedExpirationDate && effective !== openedExp
        ? "printed"
        : "opened_rule";
    return { effectiveExpirationDate: effective, expirationSource: source };
  }

  if (printedExpirationDate) {
    return { effectiveExpirationDate: printedExpirationDate, expirationSource: "printed" };
  }

  const days = getDurationForState(rules, location, false);
  return {
    effectiveExpirationDate: days !== null ? addDays(addedAt, days) : null,
    expirationSource: "inferred",
  };
}

/**
 * Compute updated location + expiration when an unopened item is marked opened.
 */
export function computeOpenedTransition(params: {
  rules: ShelfLifeRules;
  currentLocation: StorageLocation;
  printedExpirationDate: string | null;
  openedAt?: string;
}): {
  newLocation: StorageLocation;
  movedToFridge: boolean;
  openedAt: string;
  effectiveExpirationDate: string | null;
  expirationSource: ExpirationSource;
} {
  const openedAt = params.openedAt ?? todayIsoDate();
  const movedToFridge =
    params.currentLocation === "pantry" && params.rules.refrigerateAfterOpening;
  const newLocation: StorageLocation = movedToFridge ? "fridge" : params.currentLocation;

  const openedDays = getDurationForState(params.rules, newLocation, true);
  const openedExp = openedDays !== null ? addDays(openedAt, openedDays) : null;

  // In freezer, opening a bag of frozen food keeps freezer shelf life
  if (newLocation === "freezer") {
    return {
      newLocation,
      movedToFridge: false,
      openedAt,
      effectiveExpirationDate: openedExp ?? params.printedExpirationDate,
      expirationSource: "frozen_rule",
    };
  }

  const effective = earlierDate(params.printedExpirationDate, openedExp);
  const source: ExpirationSource =
    params.printedExpirationDate && effective === params.printedExpirationDate && effective !== openedExp
      ? "printed"
      : "opened_rule";

  return {
    newLocation,
    movedToFridge,
    openedAt,
    effectiveExpirationDate: effective,
    expirationSource: source,
  };
}

/**
 * Compute updated expiration when moving an item between Pantry, Fridge, and Freezer.
 */
export function computeLocationTransition(params: {
  rules: ShelfLifeRules;
  fromLocation: StorageLocation;
  toLocation: StorageLocation;
  isOpened: boolean;
  printedExpirationDate: string | null;
  currentEffectiveDate: string | null;
  transitionDate?: string;
}): {
  effectiveExpirationDate: string | null;
  expirationSource: ExpirationSource;
} {
  const today = params.transitionDate ?? todayIsoDate();
  const { rules, fromLocation, toLocation, isOpened, printedExpirationDate } = params;

  if (fromLocation === toLocation) {
    return {
      effectiveExpirationDate: params.currentEffectiveDate,
      expirationSource: "inferred",
    };
  }

  // Moving INTO freezer pauses spoilage and extends shelf life
  if (toLocation === "freezer") {
    const freezerDays = rules.freezerDays ?? 180;
    return {
      effectiveExpirationDate: addDays(today, freezerDays),
      expirationSource: "frozen_rule",
    };
  }

  // Thawing FROM freezer -> fridge or pantry gives a shorter thawed window
  if (fromLocation === "freezer") {
    const candidateDays =
      toLocation === "fridge"
        ? rules.openedFridgeDays ?? rules.fridgeDays ?? 4
        : rules.openedPantryDays ?? rules.pantryDays ?? 2;
    const thawedDays = Math.min(candidateDays, toLocation === "fridge" ? 7 : 3);
    return {
      effectiveExpirationDate: addDays(today, Math.max(1, thawedDays)),
      expirationSource: "thawed_rule",
    };
  }

  // Moving between Pantry <-> Fridge
  const days = getDurationForState(rules, toLocation, isOpened);
  const inferred = days !== null ? addDays(today, days) : null;
  const effective = earlierDate(printedExpirationDate, inferred);
  const source: ExpirationSource =
    printedExpirationDate && effective === printedExpirationDate && effective !== inferred
      ? "printed"
      : isOpened
      ? "opened_rule"
      : "inferred";

  return {
    effectiveExpirationDate: effective,
    expirationSource: source,
  };
}
