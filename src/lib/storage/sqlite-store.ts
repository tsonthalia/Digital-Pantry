import type {
  CookingPreferences,
  ExpirationSource,
  GroceryListState,
  InventoryItem,
  ManualGroceryItem,
  Product,
  ProductCategory,
  ReceiptScanRecord,
  Recipe,
  RecipeIngredient,
  RecipeSourceType,
  StorageLocation,
  WeeklyPlanItem,
} from "../types.ts";
import type { PantryDataStore } from "./types.ts";

interface ProductRow {
  id: string;
  name: string;
  normalized_name: string;
  category: string;
  default_location: string;
  default_unit: string;
  pantry_days: number | null;
  fridge_days: number | null;
  freezer_days: number | null;
  opened_pantry_days: number | null;
  opened_fridge_days: number | null;
  refrigerate_after_opening: number;
  aliases: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface InventoryRow {
  id: string;
  product_id: string;
  quantity: number;
  unit: string;
  location: string;
  is_opened: number;
  opened_at: string | null;
  added_at: string;
  printed_expiration_date: string | null;
  effective_expiration_date: string | null;
  expiration_source: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface ReceiptScanRow {
  id: string;
  store_name: string | null;
  purchased_at: string | null;
  item_count: number;
  created_at: string;
}

interface RecipeRow {
  id: string;
  title: string;
  description: string | null;
  categories: string;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  ingredients: string;
  instructions: string;
  source_type: string;
  source_url: string | null;
  source_name: string | null;
  is_favorite: number;
  in_recipe_book: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface CookingPreferencesRow {
  id: string;
  preferred_stores: string;
  cook_sessions_per_week: number;
  meals_per_session: number;
  default_recipes_per_week: number;
  default_servings_per_recipe: number;
  dietary_preferences: string;
  disliked_ingredients: string;
  cuisine_preferences: string;
  max_cook_minutes: number | null;
  prioritize_pantry: number;
  custom_notes: string | null;
  updated_at: string;
}

interface WeeklyPlanItemRow {
  id: string;
  recipe_id: string;
  servings: number;
  label: string | null;
  cooked: number;
  position: number;
  created_at: string;
}

interface GroceryListStateRow {
  id: string;
  checked_keys: string;
  already_have_keys: string;
  manual_items: string;
  updated_at: string;
}

function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    // ignore
  }
  return [];
}

function mapRecipe(row: RecipeRow): Recipe {
  let ingredients: RecipeIngredient[] = [];
  try {
    const parsed = JSON.parse(row.ingredients);
    if (Array.isArray(parsed)) {
      ingredients = parsed as RecipeIngredient[];
    }
  } catch {
    ingredients = [];
  }

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    categories: parseJsonStringArray(row.categories),
    servings: Number(row.servings) || 2,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    ingredients,
    instructions: parseJsonStringArray(row.instructions),
    sourceType: (row.source_type as RecipeSourceType) || "manual",
    sourceUrl: row.source_url,
    sourceName: row.source_name,
    isFavorite: Boolean(row.is_favorite),
    inBook: row.in_recipe_book !== 0,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCookingPreferences(row: CookingPreferencesRow): CookingPreferences {
  return {
    preferredStores: parseJsonStringArray(row.preferred_stores),
    cookSessionsPerWeek: Number(row.cook_sessions_per_week) || 2,
    mealsPerSession: Number(row.meals_per_session) || 2,
    defaultRecipesPerWeek: Number(row.default_recipes_per_week) || 2,
    defaultServingsPerRecipe: Number(row.default_servings_per_recipe) || 2,
    dietaryPreferences: parseJsonStringArray(row.dietary_preferences),
    dislikedIngredients: parseJsonStringArray(row.disliked_ingredients),
    cuisinePreferences: parseJsonStringArray(row.cuisine_preferences),
    maxCookMinutes: row.max_cook_minutes,
    prioritizePantry: Boolean(row.prioritize_pantry),
    customNotes: row.custom_notes,
    updatedAt: row.updated_at,
  };
}

function mapWeeklyPlanItem(row: WeeklyPlanItemRow): WeeklyPlanItem {
  return {
    id: row.id,
    recipeId: row.recipe_id,
    servings: Number(row.servings) || 2,
    label: row.label,
    cooked: Boolean(row.cooked),
    position: Number(row.position) || 0,
    createdAt: row.created_at,
  };
}

function mapGroceryListState(row: GroceryListStateRow): GroceryListState {
  let manualItems: ManualGroceryItem[] = [];
  try {
    const parsed = JSON.parse(row.manual_items);
    if (Array.isArray(parsed)) {
      manualItems = parsed as ManualGroceryItem[];
    }
  } catch {
    manualItems = [];
  }

  return {
    checkedKeys: parseJsonStringArray(row.checked_keys),
    alreadyHaveKeys: parseJsonStringArray(row.already_have_keys),
    manualItems,
    updatedAt: row.updated_at,
  };
}

function mapProduct(row: ProductRow): Product {
  let aliases: string[] = [];
  try {
    const parsed = JSON.parse(row.aliases);
    if (Array.isArray(parsed)) {
      aliases = parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    aliases = [];
  }

  return {
    id: row.id,
    name: row.name,
    normalizedName: row.normalized_name,
    category: row.category as ProductCategory,
    defaultLocation: row.default_location as StorageLocation,
    defaultUnit: row.default_unit,
    pantryDays: row.pantry_days,
    fridgeDays: row.fridge_days,
    freezerDays: row.freezer_days,
    openedPantryDays: row.opened_pantry_days,
    openedFridgeDays: row.opened_fridge_days,
    refrigerateAfterOpening: Boolean(row.refrigerate_after_opening),
    aliases,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInventory(row: InventoryRow): InventoryItem {
  return {
    id: row.id,
    productId: row.product_id,
    quantity: Number(row.quantity),
    unit: row.unit,
    location: row.location as StorageLocation,
    isOpened: Boolean(row.is_opened),
    openedAt: row.opened_at,
    addedAt: row.added_at,
    printedExpirationDate: row.printed_expiration_date,
    effectiveExpirationDate: row.effective_expiration_date,
    expirationSource: row.expiration_source as ExpirationSource,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadDb() {
  const mod = await import("../db.ts");
  return mod.getDb();
}

export const sqliteStore: PantryDataStore = {
  mode: "sqlite",

  async getAllProducts() {
    const db = await loadDb();
    const rows = db
      .prepare("SELECT * FROM products ORDER BY name COLLATE NOCASE ASC")
      .all() as unknown as ProductRow[];
    return rows.map(mapProduct);
  },

  async getProductById(id: string) {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM products WHERE id = ?")
      .get(id) as unknown as ProductRow | undefined;
    return row ? mapProduct(row) : null;
  },

  async getProductByNormalizedName(normalizedName: string) {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM products WHERE normalized_name = ?")
      .get(normalizedName) as unknown as ProductRow | undefined;
    return row ? mapProduct(row) : null;
  },

  async insertProduct(product: Product) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO products (
        id, name, normalized_name, category, default_location, default_unit,
        pantry_days, fridge_days, freezer_days, opened_pantry_days, opened_fridge_days,
        refrigerate_after_opening, aliases, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      product.id,
      product.name,
      product.normalizedName,
      product.category,
      product.defaultLocation,
      product.defaultUnit,
      product.pantryDays,
      product.fridgeDays,
      product.freezerDays,
      product.openedPantryDays,
      product.openedFridgeDays,
      product.refrigerateAfterOpening ? 1 : 0,
      JSON.stringify(product.aliases),
      product.notes,
      product.createdAt,
      product.updatedAt
    );
  },

  async updateProductRow(product: Product) {
    const db = await loadDb();
    db.prepare(
      `
      UPDATE products SET
        name = ?,
        normalized_name = ?,
        category = ?,
        default_location = ?,
        default_unit = ?,
        pantry_days = ?,
        fridge_days = ?,
        freezer_days = ?,
        opened_pantry_days = ?,
        opened_fridge_days = ?,
        refrigerate_after_opening = ?,
        aliases = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ?
    `
    ).run(
      product.name,
      product.normalizedName,
      product.category,
      product.defaultLocation,
      product.defaultUnit,
      product.pantryDays,
      product.fridgeDays,
      product.freezerDays,
      product.openedPantryDays,
      product.openedFridgeDays,
      product.refrigerateAfterOpening ? 1 : 0,
      JSON.stringify(product.aliases),
      product.notes,
      product.updatedAt,
      product.id
    );
  },

  async getAllInventoryItems() {
    const db = await loadDb();
    const rows = db
      .prepare("SELECT * FROM inventory_items")
      .all() as unknown as InventoryRow[];
    return rows.map(mapInventory);
  },

  async getInventoryItemById(id: string) {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM inventory_items WHERE id = ?")
      .get(id) as unknown as InventoryRow | undefined;
    return row ? mapInventory(row) : null;
  },

  async insertInventoryItem(item: InventoryItem) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO inventory_items (
        id, product_id, quantity, unit, location, is_opened, opened_at, added_at,
        printed_expiration_date, effective_expiration_date, expiration_source,
        notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      item.id,
      item.productId,
      item.quantity,
      item.unit,
      item.location,
      item.isOpened ? 1 : 0,
      item.openedAt,
      item.addedAt,
      item.printedExpirationDate,
      item.effectiveExpirationDate,
      item.expirationSource,
      item.notes,
      item.createdAt,
      item.updatedAt
    );
  },

  async updateInventoryItemRow(item: InventoryItem) {
    const db = await loadDb();
    db.prepare(
      `
      UPDATE inventory_items SET
        quantity = ?,
        unit = ?,
        location = ?,
        is_opened = ?,
        opened_at = ?,
        printed_expiration_date = ?,
        effective_expiration_date = ?,
        expiration_source = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ?
    `
    ).run(
      item.quantity,
      item.unit,
      item.location,
      item.isOpened ? 1 : 0,
      item.openedAt,
      item.printedExpirationDate,
      item.effectiveExpirationDate,
      item.expirationSource,
      item.notes,
      item.updatedAt,
      item.id
    );
  },

  async deleteInventoryItemById(id: string) {
    const db = await loadDb();
    const result = db.prepare("DELETE FROM inventory_items WHERE id = ?").run(id);
    return Number(result.changes) > 0;
  },

  async insertReceiptScan(scan) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO receipt_scans (id, store_name, purchased_at, raw_extraction_json, item_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `
    ).run(
      scan.id,
      scan.storeName,
      scan.purchasedAt,
      JSON.stringify(scan.rawExtraction),
      scan.itemCount,
      scan.createdAt
    );
  },

  async getRecentReceiptScans(limit: number) {
    const db = await loadDb();
    const rows = db
      .prepare(
        "SELECT id, store_name, purchased_at, item_count, created_at FROM receipt_scans ORDER BY created_at DESC LIMIT ?"
      )
      .all(limit) as unknown as ReceiptScanRow[];

    return rows.map((row) => ({
      id: row.id,
      storeName: row.store_name,
      purchasedAt: row.purchased_at,
      itemCount: Number(row.item_count),
      createdAt: row.created_at,
    }));
  },

  async getAllRecipes() {
    const db = await loadDb();
    const rows = db
      .prepare("SELECT * FROM recipes ORDER BY is_favorite DESC, updated_at DESC")
      .all() as unknown as RecipeRow[];
    return rows.map(mapRecipe);
  },

  async getRecipeById(id: string) {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM recipes WHERE id = ?")
      .get(id) as unknown as RecipeRow | undefined;
    return row ? mapRecipe(row) : null;
  },

  async insertRecipe(recipe: Recipe) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO recipes (
        id, title, description, categories, servings, prep_minutes, cook_minutes,
        ingredients, instructions, source_type, source_url, source_name,
        is_favorite, in_recipe_book, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      recipe.id,
      recipe.title,
      recipe.description,
      JSON.stringify(recipe.categories),
      recipe.servings,
      recipe.prepMinutes,
      recipe.cookMinutes,
      JSON.stringify(recipe.ingredients),
      JSON.stringify(recipe.instructions),
      recipe.sourceType,
      recipe.sourceUrl,
      recipe.sourceName,
      recipe.isFavorite ? 1 : 0,
      recipe.inBook ? 1 : 0,
      recipe.notes,
      recipe.createdAt,
      recipe.updatedAt
    );
  },

  async updateRecipeRow(recipe: Recipe) {
    const db = await loadDb();
    db.prepare(
      `
      UPDATE recipes SET
        title = ?,
        description = ?,
        categories = ?,
        servings = ?,
        prep_minutes = ?,
        cook_minutes = ?,
        ingredients = ?,
        instructions = ?,
        source_type = ?,
        source_url = ?,
        source_name = ?,
        is_favorite = ?,
        in_recipe_book = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ?
    `
    ).run(
      recipe.title,
      recipe.description,
      JSON.stringify(recipe.categories),
      recipe.servings,
      recipe.prepMinutes,
      recipe.cookMinutes,
      JSON.stringify(recipe.ingredients),
      JSON.stringify(recipe.instructions),
      recipe.sourceType,
      recipe.sourceUrl,
      recipe.sourceName,
      recipe.isFavorite ? 1 : 0,
      recipe.inBook ? 1 : 0,
      recipe.notes,
      recipe.updatedAt,
      recipe.id
    );
  },

  async deleteRecipeById(id: string) {
    const db = await loadDb();
    const result = db.prepare("DELETE FROM recipes WHERE id = ?").run(id);
    return Number(result.changes) > 0;
  },

  async getCookingPreferences() {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM cooking_preferences WHERE id = 'default'")
      .get() as unknown as CookingPreferencesRow | undefined;
    return row ? mapCookingPreferences(row) : null;
  },

  async upsertCookingPreferences(prefs: CookingPreferences) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO cooking_preferences (
        id, preferred_stores, cook_sessions_per_week, meals_per_session,
        default_recipes_per_week, default_servings_per_recipe,
        dietary_preferences, disliked_ingredients, cuisine_preferences,
        max_cook_minutes, prioritize_pantry, custom_notes, updated_at
      ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        preferred_stores = excluded.preferred_stores,
        cook_sessions_per_week = excluded.cook_sessions_per_week,
        meals_per_session = excluded.meals_per_session,
        default_recipes_per_week = excluded.default_recipes_per_week,
        default_servings_per_recipe = excluded.default_servings_per_recipe,
        dietary_preferences = excluded.dietary_preferences,
        disliked_ingredients = excluded.disliked_ingredients,
        cuisine_preferences = excluded.cuisine_preferences,
        max_cook_minutes = excluded.max_cook_minutes,
        prioritize_pantry = excluded.prioritize_pantry,
        custom_notes = excluded.custom_notes,
        updated_at = excluded.updated_at
    `
    ).run(
      JSON.stringify(prefs.preferredStores),
      prefs.cookSessionsPerWeek,
      prefs.mealsPerSession,
      prefs.defaultRecipesPerWeek,
      prefs.defaultServingsPerRecipe,
      JSON.stringify(prefs.dietaryPreferences),
      JSON.stringify(prefs.dislikedIngredients),
      JSON.stringify(prefs.cuisinePreferences),
      prefs.maxCookMinutes,
      prefs.prioritizePantry ? 1 : 0,
      prefs.customNotes,
      prefs.updatedAt
    );
  },

  async getWeeklyPlanItems() {
    const db = await loadDb();
    const rows = db
      .prepare("SELECT * FROM weekly_plan_items ORDER BY position ASC, created_at ASC")
      .all() as unknown as WeeklyPlanItemRow[];
    return rows.map(mapWeeklyPlanItem);
  },

  async getWeeklyPlanItemById(id: string) {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM weekly_plan_items WHERE id = ?")
      .get(id) as unknown as WeeklyPlanItemRow | undefined;
    return row ? mapWeeklyPlanItem(row) : null;
  },

  async insertWeeklyPlanItem(item: WeeklyPlanItem) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO weekly_plan_items (id, recipe_id, servings, label, cooked, position, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      item.id,
      item.recipeId,
      item.servings,
      item.label,
      item.cooked ? 1 : 0,
      item.position,
      item.createdAt
    );
  },

  async updateWeeklyPlanItemRow(item: WeeklyPlanItem) {
    const db = await loadDb();
    db.prepare(
      `
      UPDATE weekly_plan_items SET
        servings = ?,
        label = ?,
        cooked = ?,
        position = ?
      WHERE id = ?
    `
    ).run(item.servings, item.label, item.cooked ? 1 : 0, item.position, item.id);
  },

  async deleteWeeklyPlanItemById(id: string) {
    const db = await loadDb();
    const result = db.prepare("DELETE FROM weekly_plan_items WHERE id = ?").run(id);
    return Number(result.changes) > 0;
  },

  async clearWeeklyPlanItems() {
    const db = await loadDb();
    db.prepare("DELETE FROM weekly_plan_items").run();
  },

  async getGroceryListState() {
    const db = await loadDb();
    const row = db
      .prepare("SELECT * FROM grocery_list_state WHERE id = 'default'")
      .get() as unknown as GroceryListStateRow | undefined;
    return row ? mapGroceryListState(row) : null;
  },

  async upsertGroceryListState(state: GroceryListState) {
    const db = await loadDb();
    db.prepare(
      `
      INSERT INTO grocery_list_state (id, checked_keys, already_have_keys, manual_items, updated_at)
      VALUES ('default', ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        checked_keys = excluded.checked_keys,
        already_have_keys = excluded.already_have_keys,
        manual_items = excluded.manual_items,
        updated_at = excluded.updated_at
    `
    ).run(
      JSON.stringify(state.checkedKeys),
      JSON.stringify(state.alreadyHaveKeys),
      JSON.stringify(state.manualItems),
      state.updatedAt
    );
  },
};
