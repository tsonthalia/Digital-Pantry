import { inferShelfLifeFromName, normalizeName, todayIsoDate } from "./shelf-life.ts";
import type {
  ParsedReceiptItem,
  ParsedReceiptResult,
  Product,
  ProductCategory,
  ShelfLifeSuggestion,
  StorageLocation,
} from "./types.ts";

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const VALID_LOCATIONS = new Set<StorageLocation>(["pantry", "fridge", "freezer"]);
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

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (!configured || configured === "gemini-2.5-flash") {
    return DEFAULT_GEMINI_MODEL;
  }
  return configured;
}

function sanitizePositiveInt(val: unknown, fallback: number | null): number | null {
  if (val === null || val === undefined || val === "") return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.round(num);
}

function sanitizeCategory(val: unknown, fallback: ProductCategory): ProductCategory {
  if (typeof val === "string" && VALID_CATEGORIES.has(val as ProductCategory)) {
    return val as ProductCategory;
  }
  return fallback;
}

function sanitizeLocation(val: unknown, fallback: StorageLocation): StorageLocation {
  if (typeof val === "string" && VALID_LOCATIONS.has(val as StorageLocation)) {
    return val as StorageLocation;
  }
  return fallback;
}

function sanitizeIsoDate(val: unknown, fallback: string): string {
  if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function findMatchingCatalogProduct(
  catalog: Product[],
  matchedProductId: unknown,
  name: string,
  rawLine: string
): Product | null {
  if (typeof matchedProductId === "string" && matchedProductId.trim()) {
    const byId = catalog.find((p) => p.id === matchedProductId.trim());
    if (byId) return byId;
  }

  const normName = normalizeName(name);
  const normRaw = normalizeName(rawLine);

  for (const product of catalog) {
    if (product.normalizedName === normName || product.normalizedName === normRaw) {
      return product;
    }
    if (
      product.aliases.some((alias) => {
        const normAlias = normalizeName(alias);
        return normAlias === normRaw || normAlias === normName;
      })
    ) {
      return product;
    }
  }

  return null;
}

interface RawGeminiReceiptItem {
  rawLine?: string;
  name?: string;
  matchedProductId?: string | null;
  quantity?: number;
  unit?: string;
  location?: string;
  category?: string;
  pantryDays?: number | null;
  fridgeDays?: number | null;
  freezerDays?: number | null;
  openedPantryDays?: number | null;
  openedFridgeDays?: number | null;
  refrigerateAfterOpening?: boolean;
  isFood?: boolean;
  confidence?: string;
}

interface RawGeminiReceiptResponse {
  storeName?: string | null;
  purchasedAt?: string | null;
  items?: RawGeminiReceiptItem[];
}

/**
 * Post-process AI-extracted items against the user's Product Memory and built-in shelf-life fallbacks.
 */
export function normalizeParsedReceipt(
  raw: RawGeminiReceiptResponse,
  catalog: Product[],
  mode: "gemini" | "demo"
): ParsedReceiptResult {
  const purchasedAt = sanitizeIsoDate(raw.purchasedAt, todayIsoDate());
  const rawItems = Array.isArray(raw.items) ? raw.items : [];

  const items: ParsedReceiptItem[] = [];
  for (const entry of rawItems) {
    const rawLine = (entry.rawLine ?? entry.name ?? "").trim();
    const cleanedName = (entry.name ?? entry.rawLine ?? "").trim();
    if (!cleanedName) continue;

    const matchedProduct = findMatchingCatalogProduct(
      catalog,
      entry.matchedProductId,
      cleanedName,
      rawLine
    );

    const inferredFallback = inferShelfLifeFromName(cleanedName);
    const quantity =
      typeof entry.quantity === "number" && Number.isFinite(entry.quantity) && entry.quantity > 0
        ? Number(entry.quantity.toFixed(2))
        : 1;

    const confidence: "high" | "medium" | "low" =
      entry.confidence === "low" || entry.confidence === "medium" ? entry.confidence : "high";

    if (matchedProduct) {
      items.push({
        rawLine: rawLine || matchedProduct.name,
        name: matchedProduct.name,
        matchedProductId: matchedProduct.id,
        matchedFromCatalog: true,
        quantity,
        unit: entry.unit?.trim() || matchedProduct.defaultUnit,
        location: matchedProduct.defaultLocation,
        defaultLocation: matchedProduct.defaultLocation,
        defaultUnit: matchedProduct.defaultUnit,
        category: matchedProduct.category,
        pantryDays: matchedProduct.pantryDays,
        fridgeDays: matchedProduct.fridgeDays,
        freezerDays: matchedProduct.freezerDays,
        openedPantryDays: matchedProduct.openedPantryDays,
        openedFridgeDays: matchedProduct.openedFridgeDays,
        refrigerateAfterOpening: matchedProduct.refrigerateAfterOpening,
        isFood: entry.isFood !== false,
        confidence,
      });
      continue;
    }

    const category = sanitizeCategory(entry.category, inferredFallback.category);
    const location = sanitizeLocation(entry.location, inferredFallback.defaultLocation);
    const unit = entry.unit?.trim() || inferredFallback.defaultUnit;

    items.push({
      rawLine: rawLine || cleanedName,
      name: cleanedName,
      matchedProductId: null,
      matchedFromCatalog: false,
      quantity,
      unit,
      location,
      defaultLocation: location,
      defaultUnit: unit,
      category,
      pantryDays: sanitizePositiveInt(entry.pantryDays, inferredFallback.pantryDays),
      fridgeDays: sanitizePositiveInt(entry.fridgeDays, inferredFallback.fridgeDays),
      freezerDays: sanitizePositiveInt(entry.freezerDays, inferredFallback.freezerDays),
      openedPantryDays: sanitizePositiveInt(
        entry.openedPantryDays,
        inferredFallback.openedPantryDays
      ),
      openedFridgeDays: sanitizePositiveInt(
        entry.openedFridgeDays,
        inferredFallback.openedFridgeDays
      ),
      refrigerateAfterOpening:
        typeof entry.refrigerateAfterOpening === "boolean"
          ? entry.refrigerateAfterOpening
          : inferredFallback.refrigerateAfterOpening,
      isFood: entry.isFood !== false,
      confidence,
    });
  }

  return {
    storeName: raw.storeName?.trim() || null,
    purchasedAt,
    items,
    mode,
  };
}

export async function parseReceiptWithGemini(params: {
  imageBase64: string;
  mimeType: string;
  catalog: Product[];
}): Promise<ParsedReceiptResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in .env.local");
  }

  const model = getGeminiModel();
  const catalogContext = params.catalog.slice(0, 120).map((p) => ({
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    defaultLocation: p.defaultLocation,
  }));

  const prompt = `You are a grocery receipt parser for a personal digital pantry app.
Analyze this receipt photo and extract every purchased product line item.

Rules:
1. Ignore subtotals, taxes, bag fees, loyalty discounts, coupons, bottle deposits, payment lines, and change due.
2. Expand cryptic store abbreviations into clean, human-readable grocery product names (e.g. "TJ ORG HVY CRM" -> "Organic Heavy Cream", "HASS AVO 4CT" -> "Avocados").
3. Preserve the exact raw text from the receipt in "rawLine" so the app can learn store aliases.
4. Check the user's existing product catalog below. If a line item clearly matches one of these existing products (by name or alias), set "matchedProductId" to that product's "id" and use its canonical name. Otherwise set "matchedProductId" to null.
5. For non-food household items (like paper towels, dish soap, trash bags), still include them if clearly purchased, but set "isFood": false so the user can leave them unchecked.
6. Estimate sensible storage location ("pantry", "fridge", or "freezer"), quantity, unit (e.g. "carton", "bag", "jar", "pack", "count", "lb", "bottle", "can", "loaf", "bunch"), category (use "spices" for dried spices, dried herbs, salts, peppercorns, extracts, and seasoning blends), and shelf-life days (unopened pantry/fridge/freezer and opened pantry/fridge, plus "refrigerateAfterOpening" true for shelf-stable sauces/broths/milks that must go in the fridge once opened).
7. Use null for shelf-life fields that do not apply (e.g. raw meat has pantryDays: null; salt and baking soda do not expire so pantryDays/openedPantryDays are null).
8. Extract storeName and purchasedAt (YYYY-MM-DD) if visible on the receipt; otherwise null.

User's existing product catalog:
${JSON.stringify(catalogContext)}`;

  const responseSchema = {
    type: "OBJECT",
    properties: {
      storeName: { type: "STRING", nullable: true },
      purchasedAt: { type: "STRING", nullable: true },
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            rawLine: { type: "STRING" },
            name: { type: "STRING" },
            matchedProductId: { type: "STRING", nullable: true },
            quantity: { type: "NUMBER" },
            unit: { type: "STRING" },
            location: { type: "STRING", enum: ["pantry", "fridge", "freezer"] },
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
            pantryDays: { type: "INTEGER", nullable: true },
            fridgeDays: { type: "INTEGER", nullable: true },
            freezerDays: { type: "INTEGER", nullable: true },
            openedPantryDays: { type: "INTEGER", nullable: true },
            openedFridgeDays: { type: "INTEGER", nullable: true },
            refrigerateAfterOpening: { type: "BOOLEAN" },
            isFood: { type: "BOOLEAN" },
            confidence: { type: "STRING", enum: ["high", "medium", "low"] },
          },
          required: ["rawLine", "name", "quantity", "unit", "location", "category", "isFood"],
        },
      },
    },
    required: ["items"],
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: params.mimeType,
                data: params.imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API request failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!jsonText) {
    throw new Error("Gemini returned an empty response for this receipt.");
  }

  const parsed = JSON.parse(jsonText) as RawGeminiReceiptResponse;
  return normalizeParsedReceipt(parsed, params.catalog, "gemini");
}

export async function inferShelfLifeWithGemini(itemName: string): Promise<ShelfLifeSuggestion> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const fallback = inferShelfLifeFromName(itemName);
  if (!apiKey) {
    return fallback;
  }

  const model = getGeminiModel();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = `Estimate realistic USDA-aligned home food storage and shelf-life defaults (in days) for: "${itemName.trim()}".
Use category "spices" for dried spices, dried herbs, salts, peppercorns, and seasoning blends.
Return null for storage locations that are unsafe or unsuitable (e.g. pantryDays: null for fresh meat or milk), or for items that do not expire (e.g. salt).
Set refrigerateAfterOpening to true if unopened it sits in the pantry but must be refrigerated after opening.`;

  const responseSchema = {
    type: "OBJECT",
    properties: {
      defaultLocation: { type: "STRING", enum: ["pantry", "fridge", "freezer"] },
      defaultUnit: { type: "STRING" },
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
      pantryDays: { type: "INTEGER", nullable: true },
      fridgeDays: { type: "INTEGER", nullable: true },
      freezerDays: { type: "INTEGER", nullable: true },
      openedPantryDays: { type: "INTEGER", nullable: true },
      openedFridgeDays: { type: "INTEGER", nullable: true },
      refrigerateAfterOpening: { type: "BOOLEAN" },
    },
    required: ["defaultLocation", "defaultUnit", "category", "refrigerateAfterOpening"],
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema,
      },
    }),
  });

  if (!res.ok) {
    return fallback;
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return fallback;

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    return {
      matchedName: itemName.trim(),
      source: "ai",
      defaultLocation: sanitizeLocation(parsed.defaultLocation, fallback.defaultLocation),
      defaultUnit:
        typeof parsed.defaultUnit === "string" && parsed.defaultUnit.trim()
          ? parsed.defaultUnit.trim()
          : fallback.defaultUnit,
      category: sanitizeCategory(parsed.category, fallback.category),
      pantryDays: sanitizePositiveInt(parsed.pantryDays, fallback.pantryDays),
      fridgeDays: sanitizePositiveInt(parsed.fridgeDays, fallback.fridgeDays),
      freezerDays: sanitizePositiveInt(parsed.freezerDays, fallback.freezerDays),
      openedPantryDays: sanitizePositiveInt(parsed.openedPantryDays, fallback.openedPantryDays),
      openedFridgeDays: sanitizePositiveInt(parsed.openedFridgeDays, fallback.openedFridgeDays),
      refrigerateAfterOpening:
        typeof parsed.refrigerateAfterOpening === "boolean"
          ? parsed.refrigerateAfterOpening
          : fallback.refrigerateAfterOpening,
    };
  } catch {
    return fallback;
  }
}

export function getDemoReceiptResult(catalog: Product[]): ParsedReceiptResult {
  const demoRaw: RawGeminiReceiptResponse = {
    storeName: "Trader Joe's (Sample Receipt)",
    purchasedAt: todayIsoDate(),
    items: [
      {
        rawLine: "TJ ORG OAT BEV 64OZ",
        name: "Oat Milk",
        quantity: 2,
        unit: "carton",
        location: "fridge",
        category: "beverages",
        isFood: true,
        confidence: "high",
      },
      {
        rawLine: "ORG BABY SPINACH 6OZ",
        name: "Baby Spinach",
        quantity: 1,
        unit: "bag",
        location: "fridge",
        category: "produce",
        isFood: true,
        confidence: "high",
      },
      {
        rawLine: "RAOS MARINARA 24OZ",
        name: "Pasta Sauce",
        quantity: 1,
        unit: "jar",
        location: "pantry",
        category: "condiments",
        isFood: true,
        confidence: "high",
      },
      {
        rawLine: "CHICKEN GYOZA POTSTCKR",
        name: "Frozen Dumplings",
        quantity: 1,
        unit: "bag",
        location: "freezer",
        category: "frozen",
        isFood: true,
        confidence: "high",
      },
      {
        rawLine: "HASS AVOCADOS 4CT",
        name: "Avocados",
        quantity: 4,
        unit: "count",
        location: "pantry",
        category: "produce",
        isFood: true,
        confidence: "medium",
      },
      {
        rawLine: "RECYCLED PAPER TOWELS",
        name: "Paper Towels",
        quantity: 1,
        unit: "pack",
        location: "pantry",
        category: "other",
        isFood: false,
        confidence: "high",
      },
    ],
  };

  return normalizeParsedReceipt(demoRaw, catalog, "demo");
}
