export type StorageLocation = "pantry" | "fridge" | "freezer";

export type ProductCategory =
  | "produce"
  | "dairy"
  | "meat_seafood"
  | "bakery"
  | "pantry_staples"
  | "spices"
  | "beverages"
  | "condiments"
  | "frozen"
  | "snacks"
  | "other";

export type InventoryFilter = "all" | StorageLocation | "spices" | "expiring";

export type ExpirationSource =
  | "printed"
  | "inferred"
  | "opened_rule"
  | "frozen_rule"
  | "thawed_rule"
  | "manual";

export type FreshnessStatus =
  | "expired"
  | "urgent"
  | "soon"
  | "fresh"
  | "no_date";

export interface ShelfLifeRules {
  defaultLocation: StorageLocation;
  category: ProductCategory;
  defaultUnit: string;
  pantryDays: number | null;
  fridgeDays: number | null;
  freezerDays: number | null;
  openedPantryDays: number | null;
  openedFridgeDays: number | null;
  refrigerateAfterOpening: boolean;
}

export interface Product extends ShelfLifeRules {
  id: string;
  name: string;
  normalizedName: string;
  aliases: string[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItem {
  id: string;
  productId: string;
  quantity: number;
  unit: string;
  location: StorageLocation;
  isOpened: boolean;
  openedAt: string | null;
  addedAt: string;
  printedExpirationDate: string | null;
  effectiveExpirationDate: string | null;
  expirationSource: ExpirationSource;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryItemWithProduct extends InventoryItem {
  product: Product;
  daysUntilExpiration: number | null;
  freshnessStatus: FreshnessStatus;
}

export interface AddInventoryInput {
  name: string;
  productId?: string;
  quantity?: number;
  unit?: string;
  location?: StorageLocation;
  category?: ProductCategory;
  isOpened?: boolean;
  openedAt?: string | null;
  addedAt?: string;
  printedExpirationDate?: string | null;
  effectiveExpirationDate?: string | null;
  notes?: string | null;
  // Optional overrides saved onto the product catalog
  pantryDays?: number | null;
  fridgeDays?: number | null;
  freezerDays?: number | null;
  openedPantryDays?: number | null;
  openedFridgeDays?: number | null;
  refrigerateAfterOpening?: boolean;
  aliases?: string[];
}

export interface ShelfLifeSuggestion extends ShelfLifeRules {
  matchedName: string;
  source: "catalog" | "preset" | "category_fallback" | "ai";
  productId?: string;
  aliases?: string[];
}

export interface ParsedReceiptItem extends ShelfLifeRules {
  rawLine: string;
  name: string;
  matchedProductId: string | null;
  matchedFromCatalog: boolean;
  quantity: number;
  unit: string;
  location: StorageLocation;
  isFood: boolean;
  confidence: "high" | "medium" | "low";
}

export interface ParsedReceiptResult {
  storeName: string | null;
  purchasedAt: string;
  items: ParsedReceiptItem[];
  mode: "gemini" | "demo";
}

export interface ReceiptScanRecord {
  id: string;
  storeName: string | null;
  purchasedAt: string | null;
  itemCount: number;
  createdAt: string;
}

export interface CommitReceiptItemInput {
  rawLine?: string;
  name: string;
  matchedProductId?: string | null;
  quantity: number;
  unit: string;
  location: StorageLocation;
  category: ProductCategory;
  pantryDays: number | null;
  fridgeDays: number | null;
  freezerDays: number | null;
  openedPantryDays: number | null;
  openedFridgeDays: number | null;
  refrigerateAfterOpening: boolean;
  printedExpirationDate?: string | null;
  notes?: string | null;
}

export const LOCATION_LABELS: Record<StorageLocation, string> = {
  fridge: "Fridge",
  freezer: "Freezer",
  pantry: "Pantry",
};

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  produce: "Produce",
  dairy: "Dairy & Eggs",
  meat_seafood: "Meat & Seafood",
  bakery: "Bakery",
  pantry_staples: "Pantry Staples",
  spices: "Spices & Seasonings",
  beverages: "Beverages",
  condiments: "Condiments & Sauces",
  frozen: "Frozen",
  snacks: "Snacks",
  other: "Other",
};

export const GROCERY_AISLE_ORDER: ProductCategory[] = [
  "produce",
  "bakery",
  "meat_seafood",
  "dairy",
  "pantry_staples",
  "spices",
  "condiments",
  "frozen",
  "beverages",
  "snacks",
  "other",
];

// --- Recipe Book, Personalization & Weekly Meal Planning ---

export type RecipeSourceType = "manual" | "text_import" | "url_import" | "ai_generated";

export interface RecipeIngredient {
  name: string;
  quantity: number | null;
  unit: string | null;
  notes: string | null;
  category: ProductCategory;
  optional: boolean;
  rawText: string;
}

export interface Recipe {
  id: string;
  title: string;
  description: string | null;
  categories: string[];
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  ingredients: RecipeIngredient[];
  instructions: string[];
  sourceType: RecipeSourceType;
  sourceUrl: string | null;
  sourceName: string | null;
  isFavorite: boolean;
  inBook: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRecipeInput {
  title: string;
  description?: string | null;
  categories?: string[];
  servings?: number;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  ingredients: RecipeIngredient[];
  instructions: string[];
  sourceType?: RecipeSourceType;
  sourceUrl?: string | null;
  sourceName?: string | null;
  isFavorite?: boolean;
  inBook?: boolean;
  notes?: string | null;
}

export type UpdateRecipeInput = Partial<CreateRecipeInput>;

export interface GeneratedRecipeDraft extends CreateRecipeInput {
  whyThisFits: string | null;
  usesPantryItems: string[];
}

export interface RecipeGenerationRequest {
  count?: number;
  servings?: number;
  prompt?: string;
  usePantry?: boolean;
  prioritizeExpiring?: boolean;
  excludeTitles?: string[];
  storeOverride?: string;
}

export interface RecipeGenerationResult {
  recipes: GeneratedRecipeDraft[];
  mode: "gemini" | "demo";
}

export interface CookingPreferences {
  preferredStores: string[];
  cookSessionsPerWeek: number;
  mealsPerSession: number;
  defaultRecipesPerWeek: number;
  defaultServingsPerRecipe: number;
  dietaryPreferences: string[];
  dislikedIngredients: string[];
  cuisinePreferences: string[];
  maxCookMinutes: number | null;
  prioritizePantry: boolean;
  customNotes: string | null;
  updatedAt: string;
}

export type UpdateCookingPreferencesInput = Partial<Omit<CookingPreferences, "updatedAt">>;

export interface WeeklyPlanItem {
  id: string;
  recipeId: string;
  servings: number;
  label: string | null;
  cooked: boolean;
  position: number;
  createdAt: string;
}

export interface WeeklyPlanItemWithRecipe extends WeeklyPlanItem {
  recipe: Recipe;
}

export interface ManualGroceryItem {
  id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  category: ProductCategory;
  checked: boolean;
  notes: string | null;
}

export interface GroceryListState {
  checkedKeys: string[];
  alreadyHaveKeys: string[];
  manualItems: ManualGroceryItem[];
  updatedAt: string;
}

export type UpdateGroceryListStateInput = Partial<Omit<GroceryListState, "updatedAt">>;

export const DEFAULT_RECIPE_CATEGORIES: string[] = [
  "Dinner",
  "Lunch",
  "Breakfast",
  "Weeknight",
  "Meal Prep",
  "Trader Joe's",
  "High Protein",
  "Quick",
  "Vegetarian",
  "Comfort Food",
];

export const POPULAR_STORES: string[] = [
  "Trader Joe's",
  "Whole Foods",
  "Costco",
  "Target",
  "Aldi",
  "Kroger",
  "Safeway",
  "Sprouts",
];

export const DEFAULT_COOKING_PREFERENCES: Omit<CookingPreferences, "updatedAt"> = {
  preferredStores: [],
  cookSessionsPerWeek: 2,
  mealsPerSession: 2,
  defaultRecipesPerWeek: 2,
  defaultServingsPerRecipe: 2,
  dietaryPreferences: [],
  dislikedIngredients: [],
  cuisinePreferences: [],
  maxCookMinutes: 45,
  prioritizePantry: true,
  customNotes: null,
};
