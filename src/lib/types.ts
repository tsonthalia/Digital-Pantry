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
