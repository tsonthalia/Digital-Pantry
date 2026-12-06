import crypto from "node:crypto";
import {
  addDays,
  computeInitialExpiration,
  computeLocationTransition,
  computeOpenedTransition,
  getFreshnessStatus,
  inferShelfLifeFromName,
  normalizeName,
  searchBuiltInPresets,
  todayIsoDate,
} from "./shelf-life.ts";
import { sqliteStore } from "./storage/sqlite-store.ts";
import type { PantryDataStore } from "./storage/types.ts";
import {
  CATEGORY_LABELS,
  DEFAULT_COOKING_PREFERENCES,
  type AddInventoryInput,
  type CommitReceiptItemInput,
  type CookingPreferences,
  type CreateRecipeInput,
  type ExpirationSource,
  type GroceryListState,
  type InventoryFilter,
  type InventoryItem,
  type InventoryItemWithProduct,
  type ManualGroceryItem,
  type Product,
  type ProductCategory,
  type ReceiptScanRecord,
  type Recipe,
  type RecipeIngredient,
  type ShelfLifeRules,
  type ShelfLifeSuggestion,
  type StorageLocation,
  type UpdateCookingPreferencesInput,
  type UpdateGroceryListStateInput,
  type UpdateRecipeInput,
  type WeeklyPlanItem,
  type WeeklyPlanItemWithRecipe,
} from "./types.ts";

function sanitizeStringList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function sanitizeIngredients(list: unknown): RecipeIngredient[] {
  if (!Array.isArray(list)) return [];
  const out: RecipeIngredient[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<RecipeIngredient>;
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    const rawText = typeof raw.rawText === "string" ? raw.rawText.trim() : "";
    if (!name && !rawText) continue;
    const finalName = name || rawText;
    const qty =
      typeof raw.quantity === "number" && Number.isFinite(raw.quantity) && raw.quantity > 0
        ? Math.round(raw.quantity * 1000) / 1000
        : null;
    const unit = typeof raw.unit === "string" && raw.unit.trim() ? raw.unit.trim() : null;
    const notes = typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim() : null;
    const inferred = inferShelfLifeFromName(finalName);
    const category = (raw.category ?? inferred.category) as ProductCategory;
    out.push({
      name: finalName,
      quantity: qty,
      unit,
      notes,
      category,
      optional: Boolean(raw.optional),
      rawText:
        rawText ||
        [qty !== null ? String(qty) : "", unit ?? "", finalName, notes ? `(${notes})` : ""]
          .filter(Boolean)
          .join(" "),
    });
  }
  return out;
}

function sanitizeManualGroceryItems(list: unknown): ManualGroceryItem[] {
  if (!Array.isArray(list)) return [];
  const out: ManualGroceryItem[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<ManualGroceryItem>;
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name) continue;
    const inferred = inferShelfLifeFromName(name);
    out.push({
      id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : crypto.randomUUID(),
      name,
      quantity:
        typeof raw.quantity === "number" && Number.isFinite(raw.quantity) && raw.quantity > 0
          ? raw.quantity
          : null,
      unit: typeof raw.unit === "string" && raw.unit.trim() ? raw.unit.trim() : null,
      category: (raw.category ?? inferred.category) as ProductCategory,
      checked: Boolean(raw.checked),
      notes: typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim() : null,
    });
  }
  return out;
}

function attachProductAndFreshness(
  item: InventoryItem,
  product: Product,
  referenceDate: string = todayIsoDate()
): InventoryItemWithProduct {
  const { daysUntilExpiration, freshnessStatus } = getFreshnessStatus(
    item.effectiveExpirationDate,
    referenceDate
  );
  return {
    ...item,
    product,
    daysUntilExpiration,
    freshnessStatus,
  };
}

export function createPantryRepository(store: PantryDataStore) {
  async function listProducts(query?: string): Promise<Product[]> {
    const products = await store.getAllProducts();
    if (!query || !query.trim()) return products;

    const q = normalizeName(query);
    return products.filter(
      (p) =>
        p.normalizedName.includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.aliases.some((alias) => normalizeName(alias).includes(q))
    );
  }

  async function getProductById(id: string): Promise<Product | null> {
    return store.getProductById(id);
  }

  async function findProductByNameOrAlias(name: string): Promise<Product | null> {
    const normalized = normalizeName(name);
    if (!normalized) return null;

    const exact = await store.getProductByNormalizedName(normalized);
    if (exact) return exact;

    const all = await store.getAllProducts();
    for (const product of all) {
      if (product.aliases.some((a) => normalizeName(a) === normalized)) {
        return product;
      }
    }
    return null;
  }

  async function getSuggestionsForQuery(query: string): Promise<ShelfLifeSuggestion[]> {
    const q = normalizeName(query);
    if (!q) return [];

    const catalogMatches = (await listProducts(q))
      .slice(0, 5)
      .map<ShelfLifeSuggestion>((p) => ({
        productId: p.id,
        matchedName: p.name,
        source: "catalog",
        category: p.category,
        defaultLocation: p.defaultLocation,
        defaultUnit: p.defaultUnit,
        pantryDays: p.pantryDays,
        fridgeDays: p.fridgeDays,
        freezerDays: p.freezerDays,
        openedPantryDays: p.openedPantryDays,
        openedFridgeDays: p.openedFridgeDays,
        refrigerateAfterOpening: p.refrigerateAfterOpening,
        aliases: p.aliases,
      }));

    const seenNames = new Set(catalogMatches.map((m) => normalizeName(m.matchedName)));
    const presetMatches = searchBuiltInPresets(q, 5).filter(
      (preset) => !seenNames.has(normalizeName(preset.matchedName))
    );

    return [...catalogMatches, ...presetMatches].slice(0, 6);
  }

  async function updateProduct(
    id: string,
    updates: Partial<{
      name: string;
      category: ProductCategory;
      defaultLocation: StorageLocation;
      defaultUnit: string;
      pantryDays: number | null;
      fridgeDays: number | null;
      freezerDays: number | null;
      openedPantryDays: number | null;
      openedFridgeDays: number | null;
      refrigerateAfterOpening: boolean;
      aliases: string[];
      notes: string | null;
    }>
  ): Promise<Product | null> {
    const existing = await getProductById(id);
    if (!existing) return null;

    const nextName = updates.name?.trim() || existing.name;
    const updated: Product = {
      ...existing,
      name: nextName,
      normalizedName: normalizeName(nextName),
      category: updates.category ?? existing.category,
      defaultLocation: updates.defaultLocation ?? existing.defaultLocation,
      defaultUnit: updates.defaultUnit?.trim() || existing.defaultUnit,
      pantryDays: updates.pantryDays !== undefined ? updates.pantryDays : existing.pantryDays,
      fridgeDays: updates.fridgeDays !== undefined ? updates.fridgeDays : existing.fridgeDays,
      freezerDays: updates.freezerDays !== undefined ? updates.freezerDays : existing.freezerDays,
      openedPantryDays:
        updates.openedPantryDays !== undefined
          ? updates.openedPantryDays
          : existing.openedPantryDays,
      openedFridgeDays:
        updates.openedFridgeDays !== undefined
          ? updates.openedFridgeDays
          : existing.openedFridgeDays,
      refrigerateAfterOpening:
        updates.refrigerateAfterOpening !== undefined
          ? updates.refrigerateAfterOpening
          : existing.refrigerateAfterOpening,
      aliases: updates.aliases ?? existing.aliases,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    await store.updateProductRow(updated);
    return updated;
  }

  async function listInventory(options?: {
    location?: InventoryFilter;
    query?: string;
    referenceDate?: string;
  }): Promise<InventoryItemWithProduct[]> {
    const [inventoryRows, products] = await Promise.all([
      store.getAllInventoryItems(),
      store.getAllProducts(),
    ]);

    const productMap = new Map<string, Product>();
    for (const p of products) {
      productMap.set(p.id, p);
    }

    const refDate = options?.referenceDate ?? todayIsoDate();
    let items: InventoryItemWithProduct[] = [];
    for (const row of inventoryRows) {
      const product = productMap.get(row.productId);
      if (!product) continue;
      items.push(attachProductAndFreshness(row, product, refDate));
    }

    if (options?.location && options.location !== "all") {
      if (options.location === "expiring") {
        items = items.filter(
          (i) =>
            i.freshnessStatus === "expired" ||
            i.freshnessStatus === "urgent" ||
            i.freshnessStatus === "soon"
        );
      } else if (options.location === "spices") {
        items = items.filter((i) => i.product.category === "spices");
      } else if (options.location === "pantry") {
        items = items.filter(
          (i) => i.location === "pantry" && i.product.category !== "spices"
        );
      } else {
        items = items.filter((i) => i.location === options.location);
      }
    }

    if (options?.query && options.query.trim()) {
      const tokens = normalizeName(options.query).split(" ").filter(Boolean);
      items = items.filter((item) => {
        const haystack = [
          item.product.name,
          item.product.category,
          CATEGORY_LABELS[item.product.category] ?? "",
          item.location,
          item.notes ?? "",
          item.product.notes ?? "",
          ...item.product.aliases,
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });
    }

    if (options?.location === "spices") {
      items.sort((a, b) => a.product.name.localeCompare(b.product.name));
    } else {
      items.sort((a, b) => {
        const aDays = a.daysUntilExpiration ?? Number.POSITIVE_INFINITY;
        const bDays = b.daysUntilExpiration ?? Number.POSITIVE_INFINITY;
        if (aDays !== bDays) return aDays - bDays;
        return a.product.name.localeCompare(b.product.name);
      });
    }

    return items;
  }

  async function getInventoryItem(
    id: string,
    referenceDate: string = todayIsoDate()
  ): Promise<InventoryItemWithProduct | null> {
    const item = await store.getInventoryItemById(id);
    if (!item) return null;
    const product = await store.getProductById(item.productId);
    if (!product) return null;
    return attachProductAndFreshness(item, product, referenceDate);
  }

  async function addInventoryItem(
    input: AddInventoryInput
  ): Promise<InventoryItemWithProduct> {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error("Item name is required");
    }

    const now = new Date().toISOString();
    const addedAt = input.addedAt ?? todayIsoDate();

    let product: Product | null = input.productId
      ? await getProductById(input.productId)
      : await findProductByNameOrAlias(trimmedName);

    const inferred = inferShelfLifeFromName(trimmedName, input.category ?? "other");

    if (!product) {
      const rules: ShelfLifeRules = {
        category: input.category ?? inferred.category,
        defaultLocation: input.location ?? inferred.defaultLocation,
        defaultUnit: input.unit?.trim() || inferred.defaultUnit,
        pantryDays: input.pantryDays !== undefined ? input.pantryDays : inferred.pantryDays,
        fridgeDays: input.fridgeDays !== undefined ? input.fridgeDays : inferred.fridgeDays,
        freezerDays: input.freezerDays !== undefined ? input.freezerDays : inferred.freezerDays,
        openedPantryDays:
          input.openedPantryDays !== undefined
            ? input.openedPantryDays
            : inferred.openedPantryDays,
        openedFridgeDays:
          input.openedFridgeDays !== undefined
            ? input.openedFridgeDays
            : inferred.openedFridgeDays,
        refrigerateAfterOpening:
          input.refrigerateAfterOpening !== undefined
            ? input.refrigerateAfterOpening
            : inferred.refrigerateAfterOpening,
      };

      const newProduct: Product = {
        id: crypto.randomUUID(),
        name: trimmedName,
        normalizedName: normalizeName(trimmedName),
        ...rules,
        aliases: input.aliases ?? [],
        notes: null,
        createdAt: now,
        updatedAt: now,
      };

      await store.insertProduct(newProduct);
      product = newProduct;
    } else {
      const hasRuleOverrides =
        input.pantryDays !== undefined ||
        input.fridgeDays !== undefined ||
        input.freezerDays !== undefined ||
        input.openedPantryDays !== undefined ||
        input.openedFridgeDays !== undefined ||
        input.refrigerateAfterOpening !== undefined ||
        input.category !== undefined;

      if (hasRuleOverrides) {
        product =
          (await updateProduct(product.id, {
            category: input.category,
            pantryDays: input.pantryDays,
            fridgeDays: input.fridgeDays,
            freezerDays: input.freezerDays,
            openedPantryDays: input.openedPantryDays,
            openedFridgeDays: input.openedFridgeDays,
            refrigerateAfterOpening: input.refrigerateAfterOpening,
          })) ?? product;
      }
    }

    const location: StorageLocation = input.location ?? product.defaultLocation;
    const isOpened = Boolean(input.isOpened);
    const openedAt = isOpened ? input.openedAt ?? addedAt : null;
    const printedExpirationDate = input.printedExpirationDate?.trim() || null;

    let effectiveExpirationDate: string | null;
    let expirationSource: ExpirationSource;

    if (input.effectiveExpirationDate?.trim()) {
      effectiveExpirationDate = input.effectiveExpirationDate.trim();
      expirationSource = "manual";
    } else {
      const computed = computeInitialExpiration({
        rules: product,
        location,
        isOpened,
        addedAt,
        openedAt,
        printedExpirationDate,
      });
      effectiveExpirationDate = computed.effectiveExpirationDate;
      expirationSource = computed.expirationSource;
    }

    const quantity =
      typeof input.quantity === "number" && Number.isFinite(input.quantity) && input.quantity > 0
        ? input.quantity
        : 1;
    const unit = input.unit?.trim() || product.defaultUnit;

    const newItem: InventoryItem = {
      id: crypto.randomUUID(),
      productId: product.id,
      quantity,
      unit,
      location,
      isOpened,
      openedAt,
      addedAt,
      printedExpirationDate,
      effectiveExpirationDate,
      expirationSource,
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    };

    await store.insertInventoryItem(newItem);
    return attachProductAndFreshness(newItem, product);
  }

  async function markItemOpened(
    id: string,
    options?: { openedAt?: string; keepInCurrentLocation?: boolean }
  ): Promise<{
    item: InventoryItemWithProduct;
    movedToFridge: boolean;
  } | null> {
    const existing = await getInventoryItem(id);
    if (!existing) return null;

    const transition = computeOpenedTransition({
      rules: existing.product,
      currentLocation: existing.location,
      printedExpirationDate: existing.printedExpirationDate,
      openedAt: options?.openedAt,
    });

    const finalLocation = options?.keepInCurrentLocation
      ? existing.location
      : transition.newLocation;
    const movedToFridge = !options?.keepInCurrentLocation && transition.movedToFridge;

    const updatedItem: InventoryItem = {
      id: existing.id,
      productId: existing.productId,
      quantity: existing.quantity,
      unit: existing.unit,
      location: finalLocation,
      isOpened: true,
      openedAt: transition.openedAt,
      addedAt: existing.addedAt,
      printedExpirationDate: existing.printedExpirationDate,
      effectiveExpirationDate: transition.effectiveExpirationDate,
      expirationSource: transition.expirationSource,
      notes: existing.notes,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    await store.updateInventoryItemRow(updatedItem);
    return {
      item: attachProductAndFreshness(updatedItem, existing.product),
      movedToFridge,
    };
  }

  async function moveItemLocation(
    id: string,
    toLocation: StorageLocation,
    transitionDate?: string
  ): Promise<InventoryItemWithProduct | null> {
    const existing = await getInventoryItem(id);
    if (!existing) return null;

    const transition = computeLocationTransition({
      rules: existing.product,
      fromLocation: existing.location,
      toLocation,
      isOpened: existing.isOpened,
      printedExpirationDate: existing.printedExpirationDate,
      currentEffectiveDate: existing.effectiveExpirationDate,
      transitionDate,
    });

    const updatedItem: InventoryItem = {
      id: existing.id,
      productId: existing.productId,
      quantity: existing.quantity,
      unit: existing.unit,
      location: toLocation,
      isOpened: existing.isOpened,
      openedAt: existing.openedAt,
      addedAt: existing.addedAt,
      printedExpirationDate: existing.printedExpirationDate,
      effectiveExpirationDate: transition.effectiveExpirationDate,
      expirationSource: transition.expirationSource,
      notes: existing.notes,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    await store.updateInventoryItemRow(updatedItem);
    return attachProductAndFreshness(updatedItem, existing.product);
  }

  async function updateInventoryItem(
    id: string,
    updates: Partial<{
      quantity: number;
      unit: string;
      location: StorageLocation;
      isOpened: boolean;
      openedAt: string | null;
      printedExpirationDate: string | null;
      effectiveExpirationDate: string | null;
      expirationSource: ExpirationSource;
      notes: string | null;
    }>
  ): Promise<InventoryItemWithProduct | null> {
    const existing = await getInventoryItem(id);
    if (!existing) return null;

    const quantity =
      updates.quantity !== undefined ? Math.max(0, updates.quantity) : existing.quantity;
    const unit = updates.unit !== undefined ? updates.unit.trim() || existing.unit : existing.unit;
    const location = updates.location ?? existing.location;
    const isOpened = updates.isOpened !== undefined ? updates.isOpened : existing.isOpened;
    const openedAt =
      updates.openedAt !== undefined
        ? updates.openedAt
        : isOpened
        ? existing.openedAt ?? todayIsoDate()
        : null;
    const printedExpirationDate =
      updates.printedExpirationDate !== undefined
        ? updates.printedExpirationDate?.trim() || null
        : existing.printedExpirationDate;

    let effectiveExpirationDate = existing.effectiveExpirationDate;
    let expirationSource = existing.expirationSource;

    if (updates.effectiveExpirationDate !== undefined) {
      effectiveExpirationDate = updates.effectiveExpirationDate?.trim() || null;
      expirationSource = updates.expirationSource ?? "manual";
    } else if (updates.printedExpirationDate !== undefined && !isOpened && location !== "freezer") {
      const recomputed = computeInitialExpiration({
        rules: existing.product,
        location,
        isOpened,
        addedAt: existing.addedAt,
        openedAt,
        printedExpirationDate,
      });
      effectiveExpirationDate = recomputed.effectiveExpirationDate;
      expirationSource = recomputed.expirationSource;
    }

    const notes = updates.notes !== undefined ? updates.notes?.trim() || null : existing.notes;
    const updatedItem: InventoryItem = {
      id: existing.id,
      productId: existing.productId,
      quantity,
      unit,
      location,
      isOpened,
      openedAt,
      addedAt: existing.addedAt,
      printedExpirationDate,
      effectiveExpirationDate,
      expirationSource,
      notes,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    await store.updateInventoryItemRow(updatedItem);
    return attachProductAndFreshness(updatedItem, existing.product);
  }

  async function deleteInventoryItem(id: string): Promise<boolean> {
    return store.deleteInventoryItemById(id);
  }

  async function listReceiptScans(limit = 10): Promise<ReceiptScanRecord[]> {
    return store.getRecentReceiptScans(limit);
  }

  async function addAliasToProduct(
    productId: string,
    rawAlias: string
  ): Promise<Product | null> {
    const trimmed = rawAlias.trim();
    if (!trimmed) return getProductById(productId);
    const product = await getProductById(productId);
    if (!product) return null;

    const normAlias = normalizeName(trimmed);
    if (normAlias === product.normalizedName) {
      return product;
    }
    if (product.aliases.some((a) => normalizeName(a) === normAlias)) {
      return product;
    }

    return updateProduct(productId, {
      aliases: [...product.aliases, trimmed],
    });
  }

  async function addReceiptItemsBatch(params: {
    storeName?: string | null;
    purchasedAt?: string | null;
    items: CommitReceiptItemInput[];
  }): Promise<{ items: InventoryItemWithProduct[]; scan: ReceiptScanRecord }> {
    if (!Array.isArray(params.items) || params.items.length === 0) {
      throw new Error("Select at least one item to add.");
    }

    const purchasedAt = params.purchasedAt?.trim() || todayIsoDate();
    const createdItems: InventoryItemWithProduct[] = [];

    for (const entry of params.items) {
      const cleanName = entry.name?.trim();
      if (!cleanName) continue;

      const rawLine = entry.rawLine?.trim() || "";
      const aliases =
        rawLine && normalizeName(rawLine) !== normalizeName(cleanName) ? [rawLine] : [];

      const created = await addInventoryItem({
        name: cleanName,
        productId: entry.matchedProductId ?? undefined,
        quantity: entry.quantity,
        unit: entry.unit,
        location: entry.location,
        category: entry.category,
        addedAt: purchasedAt,
        printedExpirationDate: entry.printedExpirationDate ?? null,
        notes: entry.notes ?? null,
        pantryDays: entry.pantryDays,
        fridgeDays: entry.fridgeDays,
        freezerDays: entry.freezerDays,
        openedPantryDays: entry.openedPantryDays,
        openedFridgeDays: entry.openedFridgeDays,
        refrigerateAfterOpening: entry.refrigerateAfterOpening,
        aliases,
      });

      if (rawLine) {
        await addAliasToProduct(created.productId, rawLine);
      }

      const refreshed = await getInventoryItem(created.id);
      if (refreshed) {
        createdItems.push(refreshed);
      }
    }

    const scan: ReceiptScanRecord = {
      id: crypto.randomUUID(),
      storeName: params.storeName?.trim() || null,
      purchasedAt,
      itemCount: createdItems.length,
      createdAt: new Date().toISOString(),
    };

    await store.insertReceiptScan({
      ...scan,
      rawExtraction: params.items,
    });

    return { items: createdItems, scan };
  }

  async function listRecipes(options?: {
    query?: string;
    category?: string;
    favoriteOnly?: boolean;
    includePlanOnly?: boolean;
  }): Promise<Recipe[]> {
    let recipes = await store.getAllRecipes();

    if (!options?.includePlanOnly) {
      recipes = recipes.filter((r) => r.inBook !== false);
    }

    if (options?.favoriteOnly) {
      recipes = recipes.filter((r) => r.isFavorite);
    }

    if (options?.category && options.category.trim() && options.category !== "all") {
      const target = options.category.trim().toLowerCase();
      recipes = recipes.filter((r) => r.categories.some((c) => c.toLowerCase() === target));
    }

    if (options?.query && options.query.trim()) {
      const tokens = normalizeName(options.query).split(" ").filter(Boolean);
      recipes = recipes.filter((r) => {
        const haystack = [
          r.title,
          r.description ?? "",
          r.notes ?? "",
          r.sourceName ?? "",
          ...r.categories,
          ...r.ingredients.map((i) => `${i.name} ${i.rawText}`),
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      });
    }

    return recipes;
  }

  async function getRecipeById(id: string): Promise<Recipe | null> {
    return store.getRecipeById(id);
  }

  async function createRecipe(input: CreateRecipeInput): Promise<Recipe> {
    const title = input.title?.trim();
    if (!title) {
      throw new Error("Recipe title is required");
    }

    const now = new Date().toISOString();
    const servings =
      typeof input.servings === "number" && Number.isFinite(input.servings) && input.servings > 0
        ? Math.round(input.servings)
        : 2;
    const sourceType = input.sourceType ?? "manual";
    const inBook = input.inBook !== undefined ? Boolean(input.inBook) : true;
    const sanitizedIngredients = sanitizeIngredients(input.ingredients);

    // Prevent accidental duplicate recipes (e.g. rapid taps or re-saving an AI draft)
    const normalizedTitle = normalizeName(title);
    const allRecipes = await store.getAllRecipes();
    const incomingIngredientSig = sanitizedIngredients
      .map((i) => normalizeName(i.name))
      .sort()
      .join("|");

    const duplicate = allRecipes.find((existing) => {
      if (normalizeName(existing.title) !== normalizedTitle) return false;
      if (sourceType === "ai_generated") return true;
      const existingSig = existing.ingredients
        .map((i) => normalizeName(i.name))
        .sort()
        .join("|");
      return existingSig === incomingIngredientSig;
    });

    if (duplicate) {
      if (inBook && !duplicate.inBook) {
        const promoted: Recipe = {
          ...duplicate,
          inBook: true,
          updatedAt: now,
        };
        await store.updateRecipeRow(promoted);
        return promoted;
      }
      return duplicate;
    }

    const recipe: Recipe = {
      id: crypto.randomUUID(),
      title,
      description: input.description?.trim() || null,
      categories: sanitizeStringList(input.categories),
      servings,
      prepMinutes:
        typeof input.prepMinutes === "number" && Number.isFinite(input.prepMinutes) && input.prepMinutes >= 0
          ? Math.round(input.prepMinutes)
          : null,
      cookMinutes:
        typeof input.cookMinutes === "number" && Number.isFinite(input.cookMinutes) && input.cookMinutes >= 0
          ? Math.round(input.cookMinutes)
          : null,
      ingredients: sanitizedIngredients,
      instructions: Array.isArray(input.instructions)
        ? input.instructions
            .filter((s): s is string => typeof s === "string")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      sourceType,
      sourceUrl: input.sourceUrl?.trim() || null,
      sourceName: input.sourceName?.trim() || null,
      isFavorite: Boolean(input.isFavorite),
      inBook: Boolean(input.isFavorite) ? true : inBook,
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    };

    await store.insertRecipe(recipe);
    return recipe;
  }

  async function updateRecipe(id: string, updates: UpdateRecipeInput): Promise<Recipe | null> {
    const existing = await store.getRecipeById(id);
    if (!existing) return null;

    const nextTitle = updates.title !== undefined ? updates.title.trim() : existing.title;
    if (!nextTitle) {
      throw new Error("Recipe title is required");
    }

    const updated: Recipe = {
      ...existing,
      title: nextTitle,
      description:
        updates.description !== undefined
          ? updates.description?.trim() || null
          : existing.description,
      categories:
        updates.categories !== undefined
          ? sanitizeStringList(updates.categories)
          : existing.categories,
      servings:
        updates.servings !== undefined && Number.isFinite(updates.servings) && updates.servings > 0
          ? Math.round(updates.servings)
          : existing.servings,
      prepMinutes:
        updates.prepMinutes !== undefined
          ? updates.prepMinutes !== null && Number.isFinite(updates.prepMinutes) && updates.prepMinutes >= 0
            ? Math.round(updates.prepMinutes)
            : null
          : existing.prepMinutes,
      cookMinutes:
        updates.cookMinutes !== undefined
          ? updates.cookMinutes !== null && Number.isFinite(updates.cookMinutes) && updates.cookMinutes >= 0
            ? Math.round(updates.cookMinutes)
            : null
          : existing.cookMinutes,
      ingredients:
        updates.ingredients !== undefined
          ? sanitizeIngredients(updates.ingredients)
          : existing.ingredients,
      instructions:
        updates.instructions !== undefined
          ? updates.instructions
              .filter((s): s is string => typeof s === "string")
              .map((s) => s.trim())
              .filter(Boolean)
          : existing.instructions,
      sourceType: updates.sourceType ?? existing.sourceType,
      sourceUrl:
        updates.sourceUrl !== undefined ? updates.sourceUrl?.trim() || null : existing.sourceUrl,
      sourceName:
        updates.sourceName !== undefined ? updates.sourceName?.trim() || null : existing.sourceName,
      isFavorite: updates.isFavorite !== undefined ? Boolean(updates.isFavorite) : existing.isFavorite,
      inBook:
        updates.inBook !== undefined
          ? Boolean(updates.inBook)
          : updates.isFavorite === true
          ? true
          : existing.inBook,
      notes: updates.notes !== undefined ? updates.notes?.trim() || null : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    await store.updateRecipeRow(updated);
    return updated;
  }

  async function deleteRecipe(id: string): Promise<boolean> {
    return store.deleteRecipeById(id);
  }

  async function getCookingPreferences(): Promise<CookingPreferences> {
    const existing = await store.getCookingPreferences();
    if (existing) return existing;
    return {
      ...DEFAULT_COOKING_PREFERENCES,
      updatedAt: new Date().toISOString(),
    };
  }

  async function updateCookingPreferences(
    updates: UpdateCookingPreferencesInput
  ): Promise<CookingPreferences> {
    const existing = await getCookingPreferences();
    const cookSessionsPerWeek =
      updates.cookSessionsPerWeek !== undefined &&
      Number.isFinite(updates.cookSessionsPerWeek) &&
      updates.cookSessionsPerWeek > 0
        ? Math.min(14, Math.round(updates.cookSessionsPerWeek))
        : existing.cookSessionsPerWeek;
    const mealsPerSession =
      updates.mealsPerSession !== undefined &&
      Number.isFinite(updates.mealsPerSession) &&
      updates.mealsPerSession > 0
        ? Math.min(12, Math.round(updates.mealsPerSession))
        : existing.mealsPerSession;

    const next: CookingPreferences = {
      preferredStores:
        updates.preferredStores !== undefined
          ? sanitizeStringList(updates.preferredStores)
          : existing.preferredStores,
      cookSessionsPerWeek,
      mealsPerSession,
      defaultRecipesPerWeek:
        updates.defaultRecipesPerWeek !== undefined &&
        Number.isFinite(updates.defaultRecipesPerWeek) &&
        updates.defaultRecipesPerWeek > 0
          ? Math.min(14, Math.round(updates.defaultRecipesPerWeek))
          : existing.defaultRecipesPerWeek,
      defaultServingsPerRecipe:
        updates.defaultServingsPerRecipe !== undefined &&
        Number.isFinite(updates.defaultServingsPerRecipe) &&
        updates.defaultServingsPerRecipe > 0
          ? Math.min(12, Math.round(updates.defaultServingsPerRecipe))
          : existing.defaultServingsPerRecipe,
      dietaryPreferences:
        updates.dietaryPreferences !== undefined
          ? sanitizeStringList(updates.dietaryPreferences)
          : existing.dietaryPreferences,
      dislikedIngredients:
        updates.dislikedIngredients !== undefined
          ? sanitizeStringList(updates.dislikedIngredients)
          : existing.dislikedIngredients,
      cuisinePreferences:
        updates.cuisinePreferences !== undefined
          ? sanitizeStringList(updates.cuisinePreferences)
          : existing.cuisinePreferences,
      maxCookMinutes:
        updates.maxCookMinutes !== undefined
          ? updates.maxCookMinutes !== null &&
            Number.isFinite(updates.maxCookMinutes) &&
            updates.maxCookMinutes > 0
            ? Math.round(updates.maxCookMinutes)
            : null
          : existing.maxCookMinutes,
      prioritizePantry:
        updates.prioritizePantry !== undefined
          ? Boolean(updates.prioritizePantry)
          : existing.prioritizePantry,
      customNotes:
        updates.customNotes !== undefined
          ? updates.customNotes?.trim() || null
          : existing.customNotes,
      updatedAt: new Date().toISOString(),
    };

    await store.upsertCookingPreferences(next);
    return next;
  }

  async function listWeeklyPlan(): Promise<WeeklyPlanItemWithRecipe[]> {
    const [planItems, recipes] = await Promise.all([
      store.getWeeklyPlanItems(),
      store.getAllRecipes(),
    ]);
    const recipeMap = new Map<string, Recipe>();
    for (const r of recipes) {
      recipeMap.set(r.id, r);
    }

    const attached: WeeklyPlanItemWithRecipe[] = [];
    for (const entry of planItems) {
      const recipe = recipeMap.get(entry.recipeId);
      if (!recipe) continue;
      attached.push({ ...entry, recipe });
    }
    return attached;
  }

  async function addRecipeToWeeklyPlan(input: {
    recipeId: string;
    servings?: number;
    label?: string | null;
  }): Promise<WeeklyPlanItemWithRecipe> {
    const recipe = await store.getRecipeById(input.recipeId);
    if (!recipe) {
      throw new Error("Recipe not found");
    }

    const existing = await store.getWeeklyPlanItems();
    const prefs = await getCookingPreferences();
    const servings =
      typeof input.servings === "number" && Number.isFinite(input.servings) && input.servings > 0
        ? Math.round(input.servings)
        : recipe.servings || prefs.defaultServingsPerRecipe || 2;

    const item: WeeklyPlanItem = {
      id: crypto.randomUUID(),
      recipeId: recipe.id,
      servings,
      label: input.label?.trim() || null,
      cooked: false,
      position: existing.length,
      createdAt: new Date().toISOString(),
    };

    await store.insertWeeklyPlanItem(item);
    return { ...item, recipe };
  }

  async function updateWeeklyPlanItem(
    id: string,
    updates: Partial<{ servings: number; label: string | null; cooked: boolean; position: number }>
  ): Promise<WeeklyPlanItemWithRecipe | null> {
    const existing = await store.getWeeklyPlanItemById(id);
    if (!existing) return null;
    const recipe = await store.getRecipeById(existing.recipeId);
    if (!recipe) return null;

    const updated: WeeklyPlanItem = {
      ...existing,
      servings:
        updates.servings !== undefined && Number.isFinite(updates.servings) && updates.servings > 0
          ? Math.round(updates.servings)
          : existing.servings,
      label: updates.label !== undefined ? updates.label?.trim() || null : existing.label,
      cooked: updates.cooked !== undefined ? Boolean(updates.cooked) : existing.cooked,
      position:
        updates.position !== undefined && Number.isFinite(updates.position)
          ? Math.round(updates.position)
          : existing.position,
    };

    await store.updateWeeklyPlanItemRow(updated);
    return { ...updated, recipe };
  }

  async function removeWeeklyPlanItem(id: string): Promise<boolean> {
    const existing = await store.getWeeklyPlanItemById(id);
    const removed = await store.deleteWeeklyPlanItemById(id);
    if (removed && existing) {
      const recipe = await store.getRecipeById(existing.recipeId);
      if (recipe && !recipe.inBook) {
        const remainingPlan = await store.getWeeklyPlanItems();
        const stillReferenced = remainingPlan.some((entry) => entry.recipeId === recipe.id);
        if (!stillReferenced) {
          await store.deleteRecipeById(recipe.id);
        }
      }
    }
    return removed;
  }

  async function clearWeeklyPlan(): Promise<void> {
    await store.clearWeeklyPlanItems();
    // Clean up temporary plan-only recipes that were never saved to the Recipe Book
    const allRecipes = await store.getAllRecipes();
    for (const recipe of allRecipes) {
      if (!recipe.inBook) {
        await store.deleteRecipeById(recipe.id);
      }
    }
    const currentGrocery = await getGroceryListState();
    await store.upsertGroceryListState({
      checkedKeys: [],
      alreadyHaveKeys: [],
      manualItems: currentGrocery.manualItems.filter((m) => !m.checked),
      updatedAt: new Date().toISOString(),
    });
  }

  async function getGroceryListState(): Promise<GroceryListState> {
    const existing = await store.getGroceryListState();
    if (existing) return existing;
    return {
      checkedKeys: [],
      alreadyHaveKeys: [],
      manualItems: [],
      updatedAt: new Date().toISOString(),
    };
  }

  async function updateGroceryListState(
    updates: UpdateGroceryListStateInput
  ): Promise<GroceryListState> {
    const existing = await getGroceryListState();
    const next: GroceryListState = {
      checkedKeys:
        updates.checkedKeys !== undefined
          ? sanitizeStringList(updates.checkedKeys)
          : existing.checkedKeys,
      alreadyHaveKeys:
        updates.alreadyHaveKeys !== undefined
          ? sanitizeStringList(updates.alreadyHaveKeys)
          : existing.alreadyHaveKeys,
      manualItems:
        updates.manualItems !== undefined
          ? sanitizeManualGroceryItems(updates.manualItems)
          : existing.manualItems,
      updatedAt: new Date().toISOString(),
    };
    await store.upsertGroceryListState(next);
    return next;
  }

  async function exportAllData() {
    const [products, inventory, receiptScans, recipes, cookingPreferences, weeklyPlan, groceryListState] =
      await Promise.all([
        listProducts(),
        listInventory(),
        listReceiptScans(50),
        listRecipes({ includePlanOnly: true }),
        getCookingPreferences(),
        listWeeklyPlan(),
        getGroceryListState(),
      ]);

    return {
      exportedAt: new Date().toISOString(),
      version: 2,
      storageMode: store.mode,
      products,
      inventory,
      receiptScans,
      recipes,
      cookingPreferences,
      weeklyPlan,
      groceryListState,
    };
  }

  async function importExportedData(payload: {
    products?: Partial<Product>[];
    inventory?: Array<
      Partial<InventoryItem> & {
        product?: Partial<Product>;
      }
    >;
    recipes?: Partial<Recipe>[];
    cookingPreferences?: Partial<CookingPreferences>;
    weeklyPlan?: Array<Partial<WeeklyPlanItem>>;
    groceryListState?: Partial<GroceryListState>;
  }): Promise<{
    productsImported: number;
    itemsImported: number;
    recipesImported: number;
    weeklyPlanImported: number;
  }> {
    const productIdMap = new Map<string, string>();
    const recipeIdMap = new Map<string, string>();
    let productsImported = 0;
    let itemsImported = 0;
    let recipesImported = 0;
    let weeklyPlanImported = 0;
    const now = new Date().toISOString();

    if (Array.isArray(payload.products)) {
      for (const p of payload.products) {
        const name = p.name?.trim();
        if (!name) continue;
        const existing = await findProductByNameOrAlias(name);
        if (existing) {
          if (p.id) productIdMap.set(p.id, existing.id);
          if (Array.isArray(p.aliases)) {
            for (const alias of p.aliases) {
              if (typeof alias === "string") {
                await addAliasToProduct(existing.id, alias);
              }
            }
          }
          continue;
        }

        const inferred = inferShelfLifeFromName(name, p.category ?? "other");
        const newProduct: Product = {
          id: crypto.randomUUID(),
          name,
          normalizedName: normalizeName(name),
          category: p.category ?? inferred.category,
          defaultLocation: p.defaultLocation ?? inferred.defaultLocation,
          defaultUnit: p.defaultUnit ?? inferred.defaultUnit,
          pantryDays: p.pantryDays !== undefined ? p.pantryDays : inferred.pantryDays,
          fridgeDays: p.fridgeDays !== undefined ? p.fridgeDays : inferred.fridgeDays,
          freezerDays: p.freezerDays !== undefined ? p.freezerDays : inferred.freezerDays,
          openedPantryDays:
            p.openedPantryDays !== undefined ? p.openedPantryDays : inferred.openedPantryDays,
          openedFridgeDays:
            p.openedFridgeDays !== undefined ? p.openedFridgeDays : inferred.openedFridgeDays,
          refrigerateAfterOpening:
            p.refrigerateAfterOpening !== undefined
              ? p.refrigerateAfterOpening
              : inferred.refrigerateAfterOpening,
          aliases: Array.isArray(p.aliases) ? p.aliases : [],
          notes: p.notes ?? null,
          createdAt: p.createdAt ?? now,
          updatedAt: now,
        };
        await store.insertProduct(newProduct);
        if (p.id) productIdMap.set(p.id, newProduct.id);
        productsImported++;
      }
    }

    if (Array.isArray(payload.inventory)) {
      for (const item of payload.inventory) {
        const mappedProductId = item.productId ? productIdMap.get(item.productId) : undefined;
        const productName = item.product?.name?.trim();

        if (mappedProductId) {
          const product = await getProductById(mappedProductId);
          if (product) {
            await addInventoryItem({
              name: product.name,
              productId: product.id,
              quantity: item.quantity ?? 1,
              unit: item.unit ?? product.defaultUnit,
              location: item.location ?? product.defaultLocation,
              isOpened: item.isOpened ?? false,
              openedAt: item.openedAt ?? null,
              addedAt: item.addedAt ?? todayIsoDate(),
              printedExpirationDate: item.printedExpirationDate ?? null,
              effectiveExpirationDate: item.effectiveExpirationDate ?? null,
              notes: item.notes ?? null,
            });
            itemsImported++;
            continue;
          }
        }

        if (productName) {
          await addInventoryItem({
            name: productName,
            quantity: item.quantity ?? 1,
            unit: item.unit,
            location: item.location,
            isOpened: item.isOpened ?? false,
            openedAt: item.openedAt ?? null,
            addedAt: item.addedAt ?? todayIsoDate(),
            printedExpirationDate: item.printedExpirationDate ?? null,
            effectiveExpirationDate: item.effectiveExpirationDate ?? null,
            notes: item.notes ?? null,
          });
          itemsImported++;
        }
      }
    }

    if (Array.isArray(payload.recipes)) {
      const existingRecipes = await store.getAllRecipes();
      const existingByTitle = new Map<string, Recipe>();
      for (const r of existingRecipes) {
        existingByTitle.set(normalizeName(r.title), r);
      }

      for (const r of payload.recipes) {
        const title = r.title?.trim();
        if (!title) continue;
        const existing = existingByTitle.get(normalizeName(title));
        if (existing) {
          if (r.id) recipeIdMap.set(r.id, existing.id);
          continue;
        }
        const created = await createRecipe({
          title,
          description: r.description ?? null,
          categories: r.categories ?? [],
          servings: r.servings ?? 2,
          prepMinutes: r.prepMinutes ?? null,
          cookMinutes: r.cookMinutes ?? null,
          ingredients: r.ingredients ?? [],
          instructions: r.instructions ?? [],
          sourceType: r.sourceType ?? "manual",
          sourceUrl: r.sourceUrl ?? null,
          sourceName: r.sourceName ?? null,
          isFavorite: r.isFavorite ?? false,
          inBook: r.inBook ?? true,
          notes: r.notes ?? null,
        });
        if (r.id) recipeIdMap.set(r.id, created.id);
        existingByTitle.set(normalizeName(created.title), created);
        recipesImported++;
      }
    }

    if (payload.cookingPreferences && typeof payload.cookingPreferences === "object") {
      await updateCookingPreferences(payload.cookingPreferences);
    }

    if (Array.isArray(payload.weeklyPlan)) {
      for (const entry of payload.weeklyPlan) {
        const mappedRecipeId = entry.recipeId
          ? recipeIdMap.get(entry.recipeId) ?? entry.recipeId
          : undefined;
        if (!mappedRecipeId) continue;
        const exists = await store.getRecipeById(mappedRecipeId);
        if (!exists) continue;
        await addRecipeToWeeklyPlan({
          recipeId: mappedRecipeId,
          servings: entry.servings ?? exists.servings,
          label: entry.label ?? null,
        });
        weeklyPlanImported++;
      }
    }

    if (payload.groceryListState && typeof payload.groceryListState === "object") {
      await updateGroceryListState(payload.groceryListState);
    }

    return { productsImported, itemsImported, recipesImported, weeklyPlanImported };
  }

  async function seedSamplePantry(): Promise<InventoryItemWithProduct[]> {
    const today = todayIsoDate();
    const samples: AddInventoryInput[] = [
      {
        name: "Oat Milk",
        quantity: 1,
        unit: "carton",
        location: "fridge",
        isOpened: true,
        openedAt: addDays(today, -5),
        aliases: ["TJ ORG OAT BEV", "Oatly"],
      },
      {
        name: "Baby Spinach",
        quantity: 1,
        unit: "bag",
        location: "fridge",
        isOpened: true,
        openedAt: addDays(today, -2),
      },
      {
        name: "Chicken Breast",
        quantity: 2,
        unit: "pack",
        location: "freezer",
        notes: "Portioned for weeknight dinners",
      },
      {
        name: "Pasta Sauce",
        quantity: 2,
        unit: "jar",
        location: "pantry",
        printedExpirationDate: addDays(today, 240),
        aliases: ["RAOS MARINARA 24OZ"],
      },
      {
        name: "Greek Yogurt",
        quantity: 1,
        unit: "tub",
        location: "fridge",
        printedExpirationDate: addDays(today, 9),
      },
      {
        name: "Eggs",
        quantity: 1,
        unit: "dozen",
        location: "fridge",
        printedExpirationDate: addDays(today, 18),
      },
      {
        name: "Sourdough Bread",
        quantity: 1,
        unit: "loaf",
        location: "pantry",
        isOpened: true,
        openedAt: addDays(today, -2),
      },
      {
        name: "Chicken Broth",
        quantity: 2,
        unit: "carton",
        location: "pantry",
        printedExpirationDate: addDays(today, 300),
      },
      {
        name: "Frozen Dumplings",
        quantity: 1,
        unit: "bag",
        location: "freezer",
      },
      {
        name: "Avocados",
        quantity: 3,
        unit: "count",
        location: "pantry",
        addedAt: addDays(today, -3),
      },
      {
        name: "Kosher Salt",
        quantity: 1,
        unit: "box",
        location: "pantry",
        category: "spices",
      },
      {
        name: "Smoked Paprika",
        quantity: 1,
        unit: "jar",
        location: "pantry",
        category: "spices",
      },
      {
        name: "Ground Cumin",
        quantity: 1,
        unit: "jar",
        location: "pantry",
        category: "spices",
      },
    ];

    const created: InventoryItemWithProduct[] = [];
    for (const sample of samples) {
      created.push(await addInventoryItem(sample));
    }
    return created;
  }

  return {
    listProducts,
    getProductById,
    findProductByNameOrAlias,
    getSuggestionsForQuery,
    updateProduct,
    listInventory,
    getInventoryItem,
    addInventoryItem,
    markItemOpened,
    moveItemLocation,
    updateInventoryItem,
    deleteInventoryItem,
    listReceiptScans,
    addAliasToProduct,
    addReceiptItemsBatch,
    exportAllData,
    importExportedData,
    seedSamplePantry,
    listRecipes,
    getRecipeById,
    createRecipe,
    updateRecipe,
    deleteRecipe,
    getCookingPreferences,
    updateCookingPreferences,
    listWeeklyPlan,
    addRecipeToWeeklyPlan,
    updateWeeklyPlanItem,
    removeWeeklyPlanItem,
    clearWeeklyPlan,
    getGroceryListState,
    updateGroceryListState,
  };
}

export type PantryRepository = ReturnType<typeof createPantryRepository>;

// Default local SQLite repository exports for tests & scripts
const localRepo = createPantryRepository(sqliteStore);

export const listProducts = localRepo.listProducts;
export const getProductById = localRepo.getProductById;
export const findProductByNameOrAlias = localRepo.findProductByNameOrAlias;
export const getSuggestionsForQuery = localRepo.getSuggestionsForQuery;
export const updateProduct = localRepo.updateProduct;
export const listInventory = localRepo.listInventory;
export const getInventoryItem = localRepo.getInventoryItem;
export const addInventoryItem = localRepo.addInventoryItem;
export const markItemOpened = localRepo.markItemOpened;
export const moveItemLocation = localRepo.moveItemLocation;
export const updateInventoryItem = localRepo.updateInventoryItem;
export const deleteInventoryItem = localRepo.deleteInventoryItem;
export const listReceiptScans = localRepo.listReceiptScans;
export const addAliasToProduct = localRepo.addAliasToProduct;
export const addReceiptItemsBatch = localRepo.addReceiptItemsBatch;
export const exportAllData = localRepo.exportAllData;
export const importExportedData = localRepo.importExportedData;
export const seedSamplePantry = localRepo.seedSamplePantry;
export const listRecipes = localRepo.listRecipes;
export const getRecipeById = localRepo.getRecipeById;
export const createRecipe = localRepo.createRecipe;
export const updateRecipe = localRepo.updateRecipe;
export const deleteRecipe = localRepo.deleteRecipe;
export const getCookingPreferences = localRepo.getCookingPreferences;
export const updateCookingPreferences = localRepo.updateCookingPreferences;
export const listWeeklyPlan = localRepo.listWeeklyPlan;
export const addRecipeToWeeklyPlan = localRepo.addRecipeToWeeklyPlan;
export const updateWeeklyPlanItem = localRepo.updateWeeklyPlanItem;
export const removeWeeklyPlanItem = localRepo.removeWeeklyPlanItem;
export const clearWeeklyPlan = localRepo.clearWeeklyPlan;
export const getGroceryListState = localRepo.getGroceryListState;
export const updateGroceryListState = localRepo.updateGroceryListState;
