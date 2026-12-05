import type { InventoryItem, Product, ReceiptScanRecord } from "../types.ts";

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
}
