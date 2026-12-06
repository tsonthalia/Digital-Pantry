import type { SupabaseClient } from "@supabase/supabase-js";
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

export { normalizeSupabaseUrl } from "../supabase/config.ts";

interface SupabaseProductRow {
  id: string;
  pantry_id: string;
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
  refrigerate_after_opening: boolean;
  aliases: unknown;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SupabaseInventoryRow {
  id: string;
  pantry_id: string;
  product_id: string;
  quantity: number;
  unit: string;
  location: string;
  is_opened: boolean;
  opened_at: string | null;
  added_at: string;
  printed_expiration_date: string | null;
  effective_expiration_date: string | null;
  expiration_source: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SupabaseReceiptScanRow {
  id: string;
  store_name: string | null;
  purchased_at: string | null;
  item_count: number;
  created_at: string;
}

interface SupabaseRecipeRow {
  id: string;
  pantry_id: string;
  title: string;
  description: string | null;
  categories: unknown;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  ingredients: unknown;
  instructions: unknown;
  source_type: string;
  source_url: string | null;
  source_name: string | null;
  is_favorite: boolean;
  in_recipe_book?: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SupabaseCookingPreferencesRow {
  pantry_id: string;
  preferred_stores: unknown;
  cook_sessions_per_week: number;
  meals_per_session: number;
  default_recipes_per_week: number;
  default_servings_per_recipe: number;
  dietary_preferences: unknown;
  disliked_ingredients: unknown;
  cuisine_preferences: unknown;
  max_cook_minutes: number | null;
  prioritize_pantry: boolean;
  custom_notes: string | null;
  updated_at: string;
}

interface SupabaseWeeklyPlanItemRow {
  id: string;
  pantry_id: string;
  recipe_id: string;
  servings: number;
  label: string | null;
  cooked: boolean;
  position: number;
  created_at: string;
}

interface SupabaseGroceryListStateRow {
  pantry_id: string;
  checked_keys: unknown;
  already_have_keys: unknown;
  manual_items: unknown;
  updated_at: string;
}

function asStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((v): v is string => typeof v === "string") : [];
}

function mapRecipe(row: SupabaseRecipeRow): Recipe {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    categories: asStringArray(row.categories),
    servings: Number(row.servings) || 2,
    prepMinutes: row.prep_minutes,
    cookMinutes: row.cook_minutes,
    ingredients: Array.isArray(row.ingredients) ? (row.ingredients as RecipeIngredient[]) : [],
    instructions: asStringArray(row.instructions),
    sourceType: (row.source_type as RecipeSourceType) || "manual",
    sourceUrl: row.source_url,
    sourceName: row.source_name,
    isFavorite: Boolean(row.is_favorite),
    inBook: row.in_recipe_book !== false,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCookingPreferences(row: SupabaseCookingPreferencesRow): CookingPreferences {
  return {
    preferredStores: asStringArray(row.preferred_stores),
    cookSessionsPerWeek: Number(row.cook_sessions_per_week) || 2,
    mealsPerSession: Number(row.meals_per_session) || 2,
    defaultRecipesPerWeek: Number(row.default_recipes_per_week) || 2,
    defaultServingsPerRecipe: Number(row.default_servings_per_recipe) || 2,
    dietaryPreferences: asStringArray(row.dietary_preferences),
    dislikedIngredients: asStringArray(row.disliked_ingredients),
    cuisinePreferences: asStringArray(row.cuisine_preferences),
    maxCookMinutes: row.max_cook_minutes,
    prioritizePantry: Boolean(row.prioritize_pantry),
    customNotes: row.custom_notes,
    updatedAt: row.updated_at,
  };
}

function mapWeeklyPlanItem(row: SupabaseWeeklyPlanItemRow): WeeklyPlanItem {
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

function mapGroceryListState(row: SupabaseGroceryListStateRow): GroceryListState {
  return {
    checkedKeys: asStringArray(row.checked_keys),
    alreadyHaveKeys: asStringArray(row.already_have_keys),
    manualItems: Array.isArray(row.manual_items) ? (row.manual_items as ManualGroceryItem[]) : [],
    updatedAt: row.updated_at,
  };
}

function mapProduct(row: SupabaseProductRow): Product {
  const aliases = Array.isArray(row.aliases)
    ? row.aliases.filter((a): a is string => typeof a === "string")
    : [];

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

function mapInventory(row: SupabaseInventoryRow): InventoryItem {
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

/**
 * Request-scoped Supabase store bound to a specific user's authenticated client and pantry_id.
 * Postgres RLS policies independently enforce that the signed-in user is a member of pantryId.
 */
export function createSupabasePantryStore(
  sb: SupabaseClient,
  pantryId: string
): PantryDataStore {
  return {
    mode: "supabase",

    async getAllProducts() {
      const { data, error } = await sb
        .from("products")
        .select("*")
        .eq("pantry_id", pantryId)
        .order("name", { ascending: true });
      if (error) throw new Error(`Supabase getAllProducts failed: ${error.message}`);
      return ((data ?? []) as SupabaseProductRow[]).map(mapProduct);
    },

    async getProductById(id: string) {
      const { data, error } = await sb
        .from("products")
        .select("*")
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`Supabase getProductById failed: ${error.message}`);
      return data ? mapProduct(data as SupabaseProductRow) : null;
    },

    async getProductByNormalizedName(normalizedName: string) {
      const { data, error } = await sb
        .from("products")
        .select("*")
        .eq("pantry_id", pantryId)
        .eq("normalized_name", normalizedName)
        .maybeSingle();
      if (error) throw new Error(`Supabase getProductByNormalizedName failed: ${error.message}`);
      return data ? mapProduct(data as SupabaseProductRow) : null;
    },

    async insertProduct(product: Product) {
      const { error } = await sb.from("products").insert({
        id: product.id,
        pantry_id: pantryId,
        name: product.name,
        normalized_name: product.normalizedName,
        category: product.category,
        default_location: product.defaultLocation,
        default_unit: product.defaultUnit,
        pantry_days: product.pantryDays,
        fridge_days: product.fridgeDays,
        freezer_days: product.freezerDays,
        opened_pantry_days: product.openedPantryDays,
        opened_fridge_days: product.openedFridgeDays,
        refrigerate_after_opening: product.refrigerateAfterOpening,
        aliases: product.aliases,
        notes: product.notes,
        created_at: product.createdAt,
        updated_at: product.updatedAt,
      });
      if (error) throw new Error(`Supabase insertProduct failed: ${error.message}`);
    },

    async updateProductRow(product: Product) {
      const { error } = await sb
        .from("products")
        .update({
          name: product.name,
          normalized_name: product.normalizedName,
          category: product.category,
          default_location: product.defaultLocation,
          default_unit: product.defaultUnit,
          pantry_days: product.pantryDays,
          fridge_days: product.fridgeDays,
          freezer_days: product.freezerDays,
          opened_pantry_days: product.openedPantryDays,
          opened_fridge_days: product.openedFridgeDays,
          refrigerate_after_opening: product.refrigerateAfterOpening,
          aliases: product.aliases,
          notes: product.notes,
          updated_at: product.updatedAt,
        })
        .eq("pantry_id", pantryId)
        .eq("id", product.id);
      if (error) throw new Error(`Supabase updateProductRow failed: ${error.message}`);
    },

    async getAllInventoryItems() {
      const { data, error } = await sb
        .from("inventory_items")
        .select("*")
        .eq("pantry_id", pantryId);
      if (error) throw new Error(`Supabase getAllInventoryItems failed: ${error.message}`);
      return ((data ?? []) as SupabaseInventoryRow[]).map(mapInventory);
    },

    async getInventoryItemById(id: string) {
      const { data, error } = await sb
        .from("inventory_items")
        .select("*")
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`Supabase getInventoryItemById failed: ${error.message}`);
      return data ? mapInventory(data as SupabaseInventoryRow) : null;
    },

    async insertInventoryItem(item: InventoryItem) {
      const { error } = await sb.from("inventory_items").insert({
        id: item.id,
        pantry_id: pantryId,
        product_id: item.productId,
        quantity: item.quantity,
        unit: item.unit,
        location: item.location,
        is_opened: item.isOpened,
        opened_at: item.openedAt,
        added_at: item.addedAt,
        printed_expiration_date: item.printedExpirationDate,
        effective_expiration_date: item.effectiveExpirationDate,
        expiration_source: item.expirationSource,
        notes: item.notes,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
      });
      if (error) throw new Error(`Supabase insertInventoryItem failed: ${error.message}`);
    },

    async updateInventoryItemRow(item: InventoryItem) {
      const { error } = await sb
        .from("inventory_items")
        .update({
          quantity: item.quantity,
          unit: item.unit,
          location: item.location,
          is_opened: item.isOpened,
          opened_at: item.openedAt,
          printed_expiration_date: item.printedExpirationDate,
          effective_expiration_date: item.effectiveExpirationDate,
          expiration_source: item.expirationSource,
          notes: item.notes,
          updated_at: item.updatedAt,
        })
        .eq("pantry_id", pantryId)
        .eq("id", item.id);
      if (error) throw new Error(`Supabase updateInventoryItemRow failed: ${error.message}`);
    },

    async deleteInventoryItemById(id: string) {
      const { data, error } = await sb
        .from("inventory_items")
        .delete()
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .select("id");
      if (error) throw new Error(`Supabase deleteInventoryItemById failed: ${error.message}`);
      return Array.isArray(data) && data.length > 0;
    },

    async insertReceiptScan(scan) {
      const { error } = await sb.from("receipt_scans").insert({
        id: scan.id,
        pantry_id: pantryId,
        store_name: scan.storeName,
        purchased_at: scan.purchasedAt,
        raw_extraction_json: scan.rawExtraction,
        item_count: scan.itemCount,
        created_at: scan.createdAt,
      });
      if (error) throw new Error(`Supabase insertReceiptScan failed: ${error.message}`);
    },

    async getRecentReceiptScans(limit: number) {
      const { data, error } = await sb
        .from("receipt_scans")
        .select("id, store_name, purchased_at, item_count, created_at")
        .eq("pantry_id", pantryId)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw new Error(`Supabase getRecentReceiptScans failed: ${error.message}`);
      return ((data ?? []) as SupabaseReceiptScanRow[]).map((row) => ({
        id: row.id,
        storeName: row.store_name,
        purchasedAt: row.purchased_at,
        itemCount: Number(row.item_count),
        createdAt: row.created_at,
      }));
    },

    async getAllRecipes() {
      const { data, error } = await sb
        .from("recipes")
        .select("*")
        .eq("pantry_id", pantryId)
        .order("is_favorite", { ascending: false })
        .order("updated_at", { ascending: false });
      if (error) throw new Error(`Supabase getAllRecipes failed: ${error.message}`);
      return ((data ?? []) as SupabaseRecipeRow[]).map(mapRecipe);
    },

    async getRecipeById(id: string) {
      const { data, error } = await sb
        .from("recipes")
        .select("*")
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`Supabase getRecipeById failed: ${error.message}`);
      return data ? mapRecipe(data as SupabaseRecipeRow) : null;
    },

    async insertRecipe(recipe: Recipe) {
      const { error } = await sb.from("recipes").insert({
        id: recipe.id,
        pantry_id: pantryId,
        title: recipe.title,
        description: recipe.description,
        categories: recipe.categories,
        servings: recipe.servings,
        prep_minutes: recipe.prepMinutes,
        cook_minutes: recipe.cookMinutes,
        ingredients: recipe.ingredients,
        instructions: recipe.instructions,
        source_type: recipe.sourceType,
        source_url: recipe.sourceUrl,
        source_name: recipe.sourceName,
        is_favorite: recipe.isFavorite,
        in_recipe_book: recipe.inBook,
        notes: recipe.notes,
        created_at: recipe.createdAt,
        updated_at: recipe.updatedAt,
      });
      if (error) throw new Error(`Supabase insertRecipe failed: ${error.message}`);
    },

    async updateRecipeRow(recipe: Recipe) {
      const { error } = await sb
        .from("recipes")
        .update({
          title: recipe.title,
          description: recipe.description,
          categories: recipe.categories,
          servings: recipe.servings,
          prep_minutes: recipe.prepMinutes,
          cook_minutes: recipe.cookMinutes,
          ingredients: recipe.ingredients,
          instructions: recipe.instructions,
          source_type: recipe.sourceType,
          source_url: recipe.sourceUrl,
          source_name: recipe.sourceName,
          is_favorite: recipe.isFavorite,
          in_recipe_book: recipe.inBook,
          notes: recipe.notes,
          updated_at: recipe.updatedAt,
        })
        .eq("pantry_id", pantryId)
        .eq("id", recipe.id);
      if (error) throw new Error(`Supabase updateRecipeRow failed: ${error.message}`);
    },

    async deleteRecipeById(id: string) {
      const { data, error } = await sb
        .from("recipes")
        .delete()
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .select("id");
      if (error) throw new Error(`Supabase deleteRecipeById failed: ${error.message}`);
      return Array.isArray(data) && data.length > 0;
    },

    async getCookingPreferences() {
      const { data, error } = await sb
        .from("cooking_preferences")
        .select("*")
        .eq("pantry_id", pantryId)
        .maybeSingle();
      if (error) throw new Error(`Supabase getCookingPreferences failed: ${error.message}`);
      return data ? mapCookingPreferences(data as SupabaseCookingPreferencesRow) : null;
    },

    async upsertCookingPreferences(prefs: CookingPreferences) {
      const { error } = await sb.from("cooking_preferences").upsert(
        {
          pantry_id: pantryId,
          preferred_stores: prefs.preferredStores,
          cook_sessions_per_week: prefs.cookSessionsPerWeek,
          meals_per_session: prefs.mealsPerSession,
          default_recipes_per_week: prefs.defaultRecipesPerWeek,
          default_servings_per_recipe: prefs.defaultServingsPerRecipe,
          dietary_preferences: prefs.dietaryPreferences,
          disliked_ingredients: prefs.dislikedIngredients,
          cuisine_preferences: prefs.cuisinePreferences,
          max_cook_minutes: prefs.maxCookMinutes,
          prioritize_pantry: prefs.prioritizePantry,
          custom_notes: prefs.customNotes,
          updated_at: prefs.updatedAt,
        },
        { onConflict: "pantry_id" }
      );
      if (error) throw new Error(`Supabase upsertCookingPreferences failed: ${error.message}`);
    },

    async getWeeklyPlanItems() {
      const { data, error } = await sb
        .from("weekly_plan_items")
        .select("*")
        .eq("pantry_id", pantryId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw new Error(`Supabase getWeeklyPlanItems failed: ${error.message}`);
      return ((data ?? []) as SupabaseWeeklyPlanItemRow[]).map(mapWeeklyPlanItem);
    },

    async getWeeklyPlanItemById(id: string) {
      const { data, error } = await sb
        .from("weekly_plan_items")
        .select("*")
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`Supabase getWeeklyPlanItemById failed: ${error.message}`);
      return data ? mapWeeklyPlanItem(data as SupabaseWeeklyPlanItemRow) : null;
    },

    async insertWeeklyPlanItem(item: WeeklyPlanItem) {
      const { error } = await sb.from("weekly_plan_items").insert({
        id: item.id,
        pantry_id: pantryId,
        recipe_id: item.recipeId,
        servings: item.servings,
        label: item.label,
        cooked: item.cooked,
        position: item.position,
        created_at: item.createdAt,
      });
      if (error) throw new Error(`Supabase insertWeeklyPlanItem failed: ${error.message}`);
    },

    async updateWeeklyPlanItemRow(item: WeeklyPlanItem) {
      const { error } = await sb
        .from("weekly_plan_items")
        .update({
          servings: item.servings,
          label: item.label,
          cooked: item.cooked,
          position: item.position,
        })
        .eq("pantry_id", pantryId)
        .eq("id", item.id);
      if (error) throw new Error(`Supabase updateWeeklyPlanItemRow failed: ${error.message}`);
    },

    async deleteWeeklyPlanItemById(id: string) {
      const { data, error } = await sb
        .from("weekly_plan_items")
        .delete()
        .eq("pantry_id", pantryId)
        .eq("id", id)
        .select("id");
      if (error) throw new Error(`Supabase deleteWeeklyPlanItemById failed: ${error.message}`);
      return Array.isArray(data) && data.length > 0;
    },

    async clearWeeklyPlanItems() {
      const { error } = await sb.from("weekly_plan_items").delete().eq("pantry_id", pantryId);
      if (error) throw new Error(`Supabase clearWeeklyPlanItems failed: ${error.message}`);
    },

    async getGroceryListState() {
      const { data, error } = await sb
        .from("grocery_list_state")
        .select("*")
        .eq("pantry_id", pantryId)
        .maybeSingle();
      if (error) throw new Error(`Supabase getGroceryListState failed: ${error.message}`);
      return data ? mapGroceryListState(data as SupabaseGroceryListStateRow) : null;
    },

    async upsertGroceryListState(state: GroceryListState) {
      const { error } = await sb.from("grocery_list_state").upsert(
        {
          pantry_id: pantryId,
          checked_keys: state.checkedKeys,
          already_have_keys: state.alreadyHaveKeys,
          manual_items: state.manualItems,
          updated_at: state.updatedAt,
        },
        { onConflict: "pantry_id" }
      );
      if (error) throw new Error(`Supabase upsertGroceryListState failed: ${error.message}`);
    },
  };
}
