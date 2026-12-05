import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  ExpirationSource,
  InventoryItem,
  Product,
  ProductCategory,
  ReceiptScanRecord,
  StorageLocation,
} from "../types.ts";
import type { PantryDataStore } from "./types.ts";

interface SupabaseProductRow {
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
  refrigerate_after_opening: boolean;
  aliases: unknown;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SupabaseInventoryRow {
  id: string;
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

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = "";

export function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^["']|["']$/g, "");
  if (!cleaned) return "";

  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withScheme);

    // Handle accidental paste of Supabase dashboard URL:
    // https://supabase.com/dashboard/project/<ref>/... -> https://<ref>.supabase.co
    const dashboardMatch = parsed.pathname.match(/^\/dashboard\/project\/([a-z0-9_-]+)/i);
    if (
      (parsed.hostname === "supabase.com" || parsed.hostname === "app.supabase.com") &&
      dashboardMatch
    ) {
      return `https://${dashboardMatch[1]}.supabase.co`;
    }

    // Strip any extra path such as /rest/v1 or trailing slashes
    return parsed.origin;
  } catch {
    return cleaned.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function getSupabaseClient(): SupabaseClient {
  const rawUrl = process.env.SUPABASE_URL?.trim();
  const rawKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!rawUrl || !rawKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.");
  }

  const url = normalizeSupabaseUrl(rawUrl);
  const key = rawKey.replace(/^["']|["']$/g, "");

  const configKey = `${url}::${key.slice(0, 12)}`;
  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedConfigKey = configKey;
  }
  return cachedClient;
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

export const supabaseStore: PantryDataStore = {
  mode: "supabase",

  async getAllProducts() {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from("products")
      .select("*")
      .order("name", { ascending: true });
    if (error) throw new Error(`Supabase getAllProducts failed: ${error.message}`);
    return ((data ?? []) as SupabaseProductRow[]).map(mapProduct);
  },

  async getProductById(id: string) {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from("products")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`Supabase getProductById failed: ${error.message}`);
    return data ? mapProduct(data as SupabaseProductRow) : null;
  },

  async getProductByNormalizedName(normalizedName: string) {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from("products")
      .select("*")
      .eq("normalized_name", normalizedName)
      .maybeSingle();
    if (error) throw new Error(`Supabase getProductByNormalizedName failed: ${error.message}`);
    return data ? mapProduct(data as SupabaseProductRow) : null;
  },

  async insertProduct(product: Product) {
    const sb = getSupabaseClient();
    const { error } = await sb.from("products").insert({
      id: product.id,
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
    const sb = getSupabaseClient();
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
      .eq("id", product.id);
    if (error) throw new Error(`Supabase updateProductRow failed: ${error.message}`);
  },

  async getAllInventoryItems() {
    const sb = getSupabaseClient();
    const { data, error } = await sb.from("inventory_items").select("*");
    if (error) throw new Error(`Supabase getAllInventoryItems failed: ${error.message}`);
    return ((data ?? []) as SupabaseInventoryRow[]).map(mapInventory);
  },

  async getInventoryItemById(id: string) {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from("inventory_items")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(`Supabase getInventoryItemById failed: ${error.message}`);
    return data ? mapInventory(data as SupabaseInventoryRow) : null;
  },

  async insertInventoryItem(item: InventoryItem) {
    const sb = getSupabaseClient();
    const { error } = await sb.from("inventory_items").insert({
      id: item.id,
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
    const sb = getSupabaseClient();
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
      .eq("id", item.id);
    if (error) throw new Error(`Supabase updateInventoryItemRow failed: ${error.message}`);
  },

  async deleteInventoryItemById(id: string) {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from("inventory_items")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw new Error(`Supabase deleteInventoryItemById failed: ${error.message}`);
    return Array.isArray(data) && data.length > 0;
  },

  async insertReceiptScan(scan) {
    const sb = getSupabaseClient();
    const { error } = await sb.from("receipt_scans").insert({
      id: scan.id,
      store_name: scan.storeName,
      purchased_at: scan.purchasedAt,
      raw_extraction_json: scan.rawExtraction,
      item_count: scan.itemCount,
      created_at: scan.createdAt,
    });
    if (error) throw new Error(`Supabase insertReceiptScan failed: ${error.message}`);
  },

  async getRecentReceiptScans(limit: number) {
    const sb = getSupabaseClient();
    const { data, error } = await sb
      .from("receipt_scans")
      .select("id, store_name, purchased_at, item_count, created_at")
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
};
