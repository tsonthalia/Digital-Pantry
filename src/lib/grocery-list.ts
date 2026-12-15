import { inferShelfLifeFromName, normalizeName } from "./shelf-life.ts";
import {
  GROCERY_AISLE_ORDER,
  type FreshnessStatus,
  type GroceryListState,
  type InventoryItemWithProduct,
  type ManualGroceryItem,
  type Product,
  type ProductCategory,
  type Recipe,
  type RecipeIngredient,
  type StorageLocation,
  type WeeklyPlanItemWithRecipe,
} from "./types.ts";

export interface PantryMatchInfo {
  inventoryItemId: string;
  productName: string;
  quantity: number;
  unit: string;
  location: StorageLocation;
  freshnessStatus: FreshnessStatus;
  daysUntilExpiration: number | null;
}

export interface GroceryRecipeSource {
  recipeId: string;
  recipeTitle: string;
  rawText: string;
}

export interface GroceryListItem {
  key: string;
  name: string;
  category: ProductCategory;
  amountSummary: string;
  primaryQuantity: number | null;
  primaryUnit: string | null;
  optional: boolean;
  isStaple: boolean;
  sources: GroceryRecipeSource[];
  pantryMatches: PantryMatchInfo[];
  expiredPantryMatches: PantryMatchInfo[];
  checked: boolean;
  markedAlreadyHave: boolean;
  status: "need_to_buy" | "in_pantry";
}

export interface PutAwayGroceryDraft {
  draftId: string;
  sourceKind: "recipe" | "manual";
  groceryKey?: string;
  manualItemId?: string;
  name: string;
  productId?: string;
  quantity: number;
  unit: string;
  location: StorageLocation;
  category: ProductCategory;
  recipeAmountHint: string | null;
  matchedFromCatalog: boolean;
  selected: boolean;
}

export interface ComputedGroceryList {
  needToBuy: GroceryListItem[];
  inPantry: GroceryListItem[];
  manualItems: ManualGroceryItem[];
  byAisle: Array<{
    category: ProductCategory;
    items: GroceryListItem[];
    manualItems: ManualGroceryItem[];
  }>;
  summary: {
    totalRecipeIngredients: number;
    needToBuyCount: number;
    checkedCount: number;
    inPantryCount: number;
    manualCount: number;
  };
}

export interface RecipePantryCoverage {
  totalCount: number;
  haveCount: number;
  missingCount: number;
  expiringMatchCount: number;
  matchedIngredientNames: string[];
  ingredientMatches: Record<string, PantryMatchInfo[]>;
}

const PREP_DESCRIPTORS = new Set([
  "fresh",
  "freshly",
  "chopped",
  "diced",
  "minced",
  "sliced",
  "shredded",
  "grated",
  "crushed",
  "ground",
  "cubed",
  "halved",
  "quartered",
  "peeled",
  "seeded",
  "trimmed",
  "rinsed",
  "drained",
  "cooked",
  "uncooked",
  "raw",
  "melted",
  "softened",
  "room",
  "temperature",
  "cold",
  "warm",
  "hot",
  "large",
  "medium",
  "small",
  "extra",
  "fine",
  "finely",
  "roughly",
  "thinly",
  "thickly",
  "boneless",
  "skinless",
  "organic",
  "low",
  "sodium",
  "reduced",
  "unsalted",
  "salted",
  "sweetened",
  "unsweetened",
  "plain",
  "whole",
  "optional",
  "to",
  "taste",
  "for",
  "serving",
  "garnish",
  "divided",
  "packed",
  "loosely",
  "lightly",
  "beaten",
  "trader",
  "joes",
  "tj",
  "tjs",
]);

const PANTRY_STAPLES = new Set([
  "salt",
  "kosher salt",
  "sea salt",
  "table salt",
  "black pepper",
  "pepper",
  "cracked black pepper",
  "water",
  "ice",
  "olive oil",
  "extra virgin olive oil",
  "vegetable oil",
  "canola oil",
  "avocado oil",
  "cooking spray",
  "garlic powder",
  "onion powder",
  "red pepper flakes",
  "crushed red pepper",
]);

const UNIT_ALIASES: Record<string, string> = {
  tsp: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tbsp: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  cup: "cup",
  cups: "cup",
  c: "cup",
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  g: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kilogram: "kg",
  kilograms: "kg",
  ml: "ml",
  milliliter: "ml",
  milliliters: "ml",
  l: "l",
  liter: "l",
  liters: "l",
  clove: "clove",
  cloves: "clove",
  can: "can",
  cans: "can",
  bag: "bag",
  bags: "bag",
  package: "pack",
  packages: "pack",
  pkg: "pack",
  pack: "pack",
  packs: "pack",
  bunch: "bunch",
  bunches: "bunch",
  head: "head",
  heads: "head",
  jar: "jar",
  jars: "jar",
  bottle: "bottle",
  bottles: "bottle",
  carton: "carton",
  cartons: "carton",
  box: "box",
  boxes: "box",
  slice: "slice",
  slices: "slice",
  sprig: "sprig",
  sprigs: "sprig",
  stalk: "stalk",
  stalks: "stalk",
  piece: "piece",
  pieces: "piece",
  fillet: "fillet",
  fillets: "fillet",
  breast: "breast",
  breasts: "breast",
  thigh: "thigh",
  thighs: "thigh",
  pinch: "pinch",
  pinches: "pinch",
  dash: "dash",
};

function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies") && word.length > 4) {
    return word.slice(0, -3) + "y";
  }
  if (
    word.endsWith("oes") ||
    word.endsWith("ches") ||
    word.endsWith("shes") ||
    word.endsWith("xes") ||
    word.endsWith("zes")
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith("ves") && word.length > 4) {
    return word.slice(0, -3) + "f";
  }
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) {
    return word.slice(0, -1);
  }
  return word;
}

export function canonicalizeIngredientName(name: string): string {
  const cleaned = normalizeName(name.replace(/\([^)]*\)/g, " "));
  const words = cleaned
    .split(" ")
    .filter(Boolean)
    .filter((w) => !PREP_DESCRIPTORS.has(w))
    .map(singularizeWord);

  if (words.length === 0) {
    return cleaned
      .split(" ")
      .filter(Boolean)
      .map(singularizeWord)
      .join(" ");
  }

  return words.join(" ");
}

export function normalizeUnit(unit: string | null | undefined): string | null {
  if (!unit) return null;
  const key = unit.trim().toLowerCase().replace(/\.$/, "");
  if (!key) return null;
  return UNIT_ALIASES[key] ?? key;
}

export function isCookingWater(name: string): boolean {
  return /^(?:(?:tap|boiling|lukewarm|filtered) )?water$/.test(canonicalizeIngredientName(name));
}

function isBasicStaple(canonicalName: string): boolean {
  if (PANTRY_STAPLES.has(canonicalName)) return true;
  if (canonicalName === "salt and pepper" || canonicalName === "salt pepper") return true;
  return false;
}

function formatScaledNumber(num: number): string {
  const rounded = Math.round(num * 100) / 100;
  const whole = Math.floor(rounded);
  const frac = rounded - whole;
  const fractionMap: Array<[number, string]> = [
    [0.25, "¼"],
    [0.33, "⅓"],
    [0.5, "½"],
    [0.67, "⅔"],
    [0.75, "¾"],
  ];

  for (const [val, symbol] of fractionMap) {
    if (Math.abs(frac - val) < 0.04) {
      return whole > 0 ? `${whole} ${symbol}` : symbol;
    }
  }

  if (Number.isInteger(rounded)) return String(rounded);
  return String(Math.round(rounded * 10) / 10);
}

function pluralizeUnit(unit: string, qty: number): string {
  if (qty <= 1) return unit;
  const invariable = new Set(["oz", "lb", "g", "kg", "ml", "l", "tsp", "tbsp"]);
  if (invariable.has(unit)) return unit;
  if (unit.endsWith("ch") || unit.endsWith("sh") || unit.endsWith("x")) return `${unit}es`;
  if (unit.endsWith("s")) return unit;
  return `${unit}s`;
}

// Distinct food nouns that must NOT cross-match even when sharing a protein/flavor word
const DISTINCT_MODIFIER_WORDS = new Set([
  "broth",
  "stock",
  "sauce",
  "paste",
  "powder",
  "oil",
  "vinegar",
  "milk",
  "cream",
  "cheese",
  "butter",
  "flour",
  "bread",
  "tortilla",
  "noodle",
  "pasta",
  "rice",
  "seed",
  "juice",
  "zest",
  "extract",
  "seasoning",
  "dressing",
  "salsa",
  "soup",
  "chip",
]);

function namesMatchIngredient(ingredientKey: string, candidateName: string): boolean {
  const candKey = canonicalizeIngredientName(candidateName);
  if (!ingredientKey || !candKey) return false;
  if (ingredientKey === candKey) return true;

  const ingTokens = ingredientKey.split(" ").filter(Boolean);
  const candTokens = candKey.split(" ").filter(Boolean);

  // Prevent "chicken breast" matching "chicken broth" or "garlic" matching "garlic powder"
  const ingDistinct = ingTokens.filter((t) => DISTINCT_MODIFIER_WORDS.has(t));
  const candDistinct = candTokens.filter((t) => DISTINCT_MODIFIER_WORDS.has(t));
  if (ingDistinct.join(",") !== candDistinct.join(",")) {
    return false;
  }

  // Exact token-set subset match when the shorter phrase has at least 1 meaningful token
  // and the last (head) noun matches (e.g. "spinach" <-> "baby spinach", "olive oil" <-> "extra virgin olive oil")
  const ingSet = new Set(ingTokens);
  const candSet = new Set(candTokens);
  const ingInCand = ingTokens.every((t) => candSet.has(t));
  const candInIng = candTokens.every((t) => ingSet.has(t));

  if (ingInCand || candInIng) {
    const ingHead = ingTokens[ingTokens.length - 1];
    const candHead = candTokens[candTokens.length - 1];
    if (ingHead === candHead) return true;
    // Allow 2+ word overlap like "chicken breast" vs "chicken breast tenderloin"
    const overlap = ingTokens.filter((t) => candSet.has(t)).length;
    if (overlap >= 2) return true;
  }

  return false;
}

export function findPantryMatchesForIngredient(
  ingredientName: string,
  inventory: InventoryItemWithProduct[]
): { active: PantryMatchInfo[]; expired: PantryMatchInfo[] } {
  const key = canonicalizeIngredientName(ingredientName);
  const active: PantryMatchInfo[] = [];
  const expired: PantryMatchInfo[] = [];

  if (!key) return { active, expired };

  for (const item of inventory) {
    if (item.quantity <= 0) continue;
    const candidates = [item.product.name, ...item.product.aliases];
    const matched = candidates.some((c) => namesMatchIngredient(key, c));
    if (!matched) continue;

    const info: PantryMatchInfo = {
      inventoryItemId: item.id,
      productName: item.product.name,
      quantity: item.quantity,
      unit: item.unit,
      location: item.location,
      freshnessStatus: item.freshnessStatus,
      daysUntilExpiration: item.daysUntilExpiration,
    };

    if (item.freshnessStatus === "expired") {
      expired.push(info);
    } else {
      active.push(info);
    }
  }

  return { active, expired };
}

export function computeRecipePantryCoverage(
  recipe: Recipe,
  inventory: InventoryItemWithProduct[]
): RecipePantryCoverage {
  const ingredientMatches: Record<string, PantryMatchInfo[]> = {};
  const matchedIngredientNames: string[] = [];
  let totalCount = 0;
  let haveCount = 0;
  let expiringMatchCount = 0;

  for (const ing of recipe.ingredients) {
    const key = canonicalizeIngredientName(ing.name || ing.rawText);
    if (!key) continue;
    if (ing.optional && isBasicStaple(key)) continue;

    totalCount++;
    const { active } = findPantryMatchesForIngredient(ing.name || ing.rawText, inventory);
    if (active.length > 0 || isCookingWater(key)) {
      haveCount++;
      ingredientMatches[key] = active;
      matchedIngredientNames.push(ing.name);
      if (active.some((m) => m.freshnessStatus === "urgent" || m.freshnessStatus === "soon")) {
        expiringMatchCount++;
      }
    }
  }

  return {
    totalCount,
    haveCount,
    missingCount: Math.max(0, totalCount - haveCount),
    expiringMatchCount,
    matchedIngredientNames,
    ingredientMatches,
  };
}

interface AggregatedEntry {
  key: string;
  displayName: string;
  category: ProductCategory;
  optional: boolean;
  unitTotals: Map<string, number>;
  unmeasuredCount: number;
  sources: GroceryRecipeSource[];
}

function addUnitAmount(unitTotals: Map<string, number>, qty: number, rawUnit: string | null) {
  const unit = normalizeUnit(rawUnit) ?? "";

  // Combine compatible volume units (tsp <-> tbsp) and weight units (oz <-> lb)
  if (unit === "tsp" && unitTotals.has("tbsp")) {
    unitTotals.set("tbsp", (unitTotals.get("tbsp") ?? 0) + qty / 3);
    return;
  }
  if (unit === "tbsp" && unitTotals.has("tsp")) {
    const prevTsp = unitTotals.get("tsp") ?? 0;
    unitTotals.delete("tsp");
    unitTotals.set("tbsp", prevTsp / 3 + qty);
    return;
  }
  if (unit === "oz" && unitTotals.has("lb")) {
    unitTotals.set("lb", (unitTotals.get("lb") ?? 0) + qty / 16);
    return;
  }
  if (unit === "lb" && unitTotals.has("oz")) {
    const prevOz = unitTotals.get("oz") ?? 0;
    unitTotals.delete("oz");
    unitTotals.set("lb", prevOz / 16 + qty);
    return;
  }

  unitTotals.set(unit, (unitTotals.get(unit) ?? 0) + qty);
}

function summarizeAmounts(entry: AggregatedEntry): string {
  const parts: string[] = [];
  for (const [unit, total] of entry.unitTotals.entries()) {
    const formatted = formatScaledNumber(total);
    if (!unit) {
      parts.push(formatted);
    } else {
      parts.push(`${formatted} ${pluralizeUnit(unit, total)}`);
    }
  }

  if (parts.length > 0) {
    return parts.join(" + ");
  }
  return entry.optional ? "Optional" : "As needed";
}

function titleCaseIngredient(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function scaleIngredientQuantity(
  ingredient: RecipeIngredient,
  baseServings: number,
  targetServings: number
): number | null {
  if (ingredient.quantity === null || !Number.isFinite(ingredient.quantity)) return null;
  const safeBase = baseServings > 0 ? baseServings : 2;
  const safeTarget = targetServings > 0 ? targetServings : safeBase;
  return (ingredient.quantity * safeTarget) / safeBase;
}

export function formatScaledIngredient(
  ingredient: RecipeIngredient,
  baseServings: number,
  targetServings: number
): string {
  const scaled = scaleIngredientQuantity(ingredient, baseServings, targetServings);
  if (scaled === null) {
    return ingredient.rawText || ingredient.name;
  }
  const qtyText = formatScaledNumber(scaled);
  const unitText = ingredient.unit ? ` ${pluralizeUnit(normalizeUnit(ingredient.unit) ?? ingredient.unit, scaled)}` : "";
  const notesText = ingredient.notes ? `, ${ingredient.notes}` : "";
  return `${qtyText}${unitText} ${ingredient.name}${notesText}`.trim();
}

export function computeWeeklyGroceryList(params: {
  planItems: WeeklyPlanItemWithRecipe[];
  inventory: InventoryItemWithProduct[];
  groceryState: GroceryListState;
}): ComputedGroceryList {
  const checkedSet = new Set(params.groceryState.checkedKeys.map((k) => k.toLowerCase()));
  const alreadyHaveSet = new Set(params.groceryState.alreadyHaveKeys.map((k) => k.toLowerCase()));

  const map = new Map<string, AggregatedEntry>();

  for (const planItem of params.planItems) {
    if (planItem.cooked) continue; // Already cooked meals don't need groceries!
    const recipe = planItem.recipe;

    for (const ing of recipe.ingredients) {
      const cleanName = ing.name?.trim() || ing.rawText?.trim();
      if (!cleanName) continue;
      const key = canonicalizeIngredientName(cleanName);
      if (!key || isCookingWater(key)) continue;

      let entry = map.get(key);
      if (!entry) {
        const inferred = inferShelfLifeFromName(cleanName, ing.category);
        entry = {
          key,
          displayName: titleCaseIngredient(cleanName),
          category: ing.category || inferred.category,
          optional: ing.optional,
          unitTotals: new Map<string, number>(),
          unmeasuredCount: 0,
          sources: [],
        };
        map.set(key, entry);
      } else {
        // If any recipe requires it non-optionally, mark it required
        if (!ing.optional) entry.optional = false;
        // Prefer shorter, cleaner display name
        if (cleanName.length < entry.displayName.length) {
          entry.displayName = titleCaseIngredient(cleanName);
        }
      }

      const scaledQty = scaleIngredientQuantity(ing, recipe.servings, planItem.servings);
      if (scaledQty !== null && scaledQty > 0) {
        addUnitAmount(entry.unitTotals, scaledQty, ing.unit);
      } else {
        entry.unmeasuredCount++;
      }

      entry.sources.push({
        recipeId: recipe.id,
        recipeTitle: recipe.title,
        rawText: formatScaledIngredient(ing, recipe.servings, planItem.servings),
      });
    }
  }

  const needToBuy: GroceryListItem[] = [];
  const inPantry: GroceryListItem[] = [];

  for (const entry of map.values()) {
    const { active, expired } = findPantryMatchesForIngredient(entry.displayName, params.inventory);
    const markedAlreadyHave = alreadyHaveSet.has(entry.key.toLowerCase());
    const hasActiveInPantry = active.length > 0;
    const status: "need_to_buy" | "in_pantry" =
      hasActiveInPantry || markedAlreadyHave ? "in_pantry" : "need_to_buy";

    const unitEntries = Array.from(entry.unitTotals.entries());
    const primaryEntry = unitEntries.length === 1 ? unitEntries[0] : null;
    const primaryQuantity = primaryEntry ? Number(primaryEntry[1].toFixed(2)) : null;
    const primaryUnit = primaryEntry && primaryEntry[0] ? primaryEntry[0] : null;

    const item: GroceryListItem = {
      key: entry.key,
      name: entry.displayName,
      category: entry.category,
      amountSummary: summarizeAmounts(entry),
      primaryQuantity,
      primaryUnit,
      optional: entry.optional,
      isStaple: isBasicStaple(entry.key),
      sources: entry.sources,
      pantryMatches: active,
      expiredPantryMatches: expired,
      checked: checkedSet.has(entry.key.toLowerCase()),
      markedAlreadyHave,
      status,
    };

    if (status === "in_pantry") {
      inPantry.push(item);
    } else {
      needToBuy.push(item);
    }
  }

  needToBuy.sort((a, b) => {
    if (a.isStaple !== b.isStaple) return a.isStaple ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
  inPantry.sort((a, b) => a.name.localeCompare(b.name));

  const manualItems = params.groceryState.manualItems ?? [];

  const byAisle = GROCERY_AISLE_ORDER.map((category) => ({
    category,
    items: needToBuy.filter((i) => i.category === category),
    manualItems: manualItems.filter((m) => m.category === category),
  })).filter((group) => group.items.length > 0 || group.manualItems.length > 0);

  const checkedCount =
    needToBuy.filter((i) => i.checked).length + manualItems.filter((m) => m.checked).length;

  return {
    needToBuy,
    inPantry,
    manualItems,
    byAisle,
    summary: {
      totalRecipeIngredients: map.size,
      needToBuyCount: needToBuy.length + manualItems.length,
      checkedCount,
      inPantryCount: inPantry.length,
      manualCount: manualItems.length,
    },
  };
}

export function formatGroceryListAsText(
  list: ComputedGroceryList,
  categoryLabels: Record<ProductCategory, string>,
  storeHeader?: string | null
): string {
  const lines: string[] = [];
  if (storeHeader) {
    lines.push(`Grocery List (${storeHeader})`);
  } else {
    lines.push("Grocery List");
  }
  lines.push("");

  for (const group of list.byAisle) {
    lines.push(categoryLabels[group.category]);
    for (const item of group.items) {
      const box = item.checked ? "[x]" : "[ ]";
      const amt = item.amountSummary && item.amountSummary !== "As needed" ? ` — ${item.amountSummary}` : "";
      lines.push(`${box} ${item.name}${amt}`);
    }
    for (const manual of group.manualItems) {
      const box = manual.checked ? "[x]" : "[ ]";
      const qtyPart =
        manual.quantity !== null
          ? ` — ${formatScaledNumber(manual.quantity)}${manual.unit ? ` ${manual.unit}` : ""}`
          : "";
      lines.push(`${box} ${manual.name}${qtyPart}`);
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

const PURCHASABLE_UNITS = new Set([
  "lb",
  "oz",
  "bag",
  "can",
  "jar",
  "box",
  "pack",
  "package",
  "carton",
  "bottle",
  "bunch",
  "head",
  "fillet",
  "piece",
  "loaf",
  "container",
  "tub",
  "dozen",
  "count",
  "item",
  "block",
]);

const FRACTIONAL_PURCHASE_UNITS = new Set(["lb", "oz"]);

function findMatchingCatalogProductForGrocery(
  name: string,
  products: Product[]
): Product | null {
  const norm = normalizeName(name);
  if (!norm) return null;

  for (const product of products) {
    if (product.normalizedName === norm) return product;
    if (product.aliases.some((a) => normalizeName(a) === norm)) return product;
  }

  const key = canonicalizeIngredientName(name);
  if (!key) return null;

  for (const product of products) {
    if (
      namesMatchIngredient(key, product.name) ||
      product.aliases.some((a) => namesMatchIngredient(key, a))
    ) {
      return product;
    }
  }

  return null;
}

export function buildPutAwayDraftsFromCheckedGroceries(params: {
  groceryList: ComputedGroceryList;
  products: Product[];
}): PutAwayGroceryDraft[] {
  const drafts: PutAwayGroceryDraft[] = [];

  for (const item of params.groceryList.needToBuy) {
    if (!item.checked) continue;
    const matched = findMatchingCatalogProductForGrocery(item.name, params.products);
    const inferred = inferShelfLifeFromName(item.name, item.category);
    const defaultUnit = matched?.defaultUnit || inferred.defaultUnit || "item";
    const defaultLocation = matched?.defaultLocation || inferred.defaultLocation;
    const category = matched?.category || item.category || inferred.category;

    let quantity = 1;
    let unit = defaultUnit;
    let recipeAmountHint: string | null =
      item.amountSummary && item.amountSummary !== "As needed" && item.amountSummary !== "Optional"
        ? item.amountSummary
        : null;

    const normalizedUnit = normalizeUnit(item.primaryUnit);
    if (
      item.primaryQuantity !== null &&
      item.primaryQuantity > 0 &&
      normalizedUnit &&
      PURCHASABLE_UNITS.has(normalizedUnit)
    ) {
      unit = normalizedUnit;
      quantity = FRACTIONAL_PURCHASE_UNITS.has(normalizedUnit)
        ? Number(item.primaryQuantity.toFixed(2))
        : Math.max(1, Math.ceil(item.primaryQuantity));
      // No need to repeat hint when it already matches the chosen quantity/unit
      if (Math.abs(quantity - item.primaryQuantity) < 0.01) {
        recipeAmountHint = null;
      }
    }

    drafts.push({
      draftId: `recipe:${item.key}`,
      sourceKind: "recipe",
      groceryKey: item.key,
      name: matched?.name || item.name,
      productId: matched?.id,
      quantity,
      unit,
      location: defaultLocation,
      category,
      recipeAmountHint,
      matchedFromCatalog: Boolean(matched),
      selected: true,
    });
  }

  for (const manual of params.groceryList.manualItems) {
    if (!manual.checked) continue;
    const matched = findMatchingCatalogProductForGrocery(manual.name, params.products);
    const inferred = inferShelfLifeFromName(manual.name, manual.category);

    drafts.push({
      draftId: `manual:${manual.id}`,
      sourceKind: "manual",
      manualItemId: manual.id,
      name: matched?.name || manual.name,
      productId: matched?.id,
      quantity:
        manual.quantity !== null && Number.isFinite(manual.quantity) && manual.quantity > 0
          ? Number(manual.quantity.toFixed(2))
          : 1,
      unit: manual.unit?.trim() || matched?.defaultUnit || inferred.defaultUnit || "item",
      location: matched?.defaultLocation || inferred.defaultLocation,
      category: matched?.category || manual.category || inferred.category,
      recipeAmountHint: null,
      matchedFromCatalog: Boolean(matched),
      selected: true,
    });
  }

  return drafts;
}
