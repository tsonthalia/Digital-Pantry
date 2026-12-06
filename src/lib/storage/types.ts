import type {
  CookingPreferences,
  GroceryListState,
  InventoryItem,
  Product,
  ReceiptScanRecord,
  Recipe,
  WeeklyPlanItem,
} from "../types.ts";

export interface PantryDataStore {
  readonly mode: "sqlite" | "supabase";
  getAllProducts(): Promise<Product[]>;
  getProductById(id: string): Promise<Product | null>;
  getProductByNormalizedName(normalizedName: string): Promise<Product | null>;
  insertProduct(product: Product): Promise<void>;
  updateProductRow(product: Product): Promise<void>;
  getAllInventoryItems(): Promise<InventoryItem[]>;
  getInventoryItemById(id: string): Promise<InventoryItem | null>;
  insertInventoryItem(item: InventoryItem): Promise<void>;
  updateInventoryItemRow(item: InventoryItem): Promise<void>;
  deleteInventoryItemById(id: string): Promise<boolean>;
  insertReceiptScan(scan: ReceiptScanRecord & { rawExtraction: unknown }): Promise<void>;
  getRecentReceiptScans(limit: number): Promise<ReceiptScanRecord[]>;

  // Recipes
  getAllRecipes(): Promise<Recipe[]>;
  getRecipeById(id: string): Promise<Recipe | null>;
  insertRecipe(recipe: Recipe): Promise<void>;
  updateRecipeRow(recipe: Recipe): Promise<void>;
  deleteRecipeById(id: string): Promise<boolean>;

  // Cooking Preferences
  getCookingPreferences(): Promise<CookingPreferences | null>;
  upsertCookingPreferences(prefs: CookingPreferences): Promise<void>;

  // Weekly Plan
  getWeeklyPlanItems(): Promise<WeeklyPlanItem[]>;
  getWeeklyPlanItemById(id: string): Promise<WeeklyPlanItem | null>;
  insertWeeklyPlanItem(item: WeeklyPlanItem): Promise<void>;
  updateWeeklyPlanItemRow(item: WeeklyPlanItem): Promise<void>;
  deleteWeeklyPlanItemById(id: string): Promise<boolean>;
  clearWeeklyPlanItems(): Promise<void>;

  // Grocery List State
  getGroceryListState(): Promise<GroceryListState | null>;
  upsertGroceryListState(state: GroceryListState): Promise<void>;
}
