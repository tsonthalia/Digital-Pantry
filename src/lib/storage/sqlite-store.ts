import type {
  ExpirationSource,
  InventoryItem,
  Product,
  ProductCategory,
  ReceiptScanRecord,
  StorageLocation,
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
};
