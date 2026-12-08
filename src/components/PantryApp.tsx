"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  ChefHat,
  ListChecks,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  X,
} from "lucide-react";
import { AddItemSheet } from "./AddItemSheet";
import { CookingPreferencesSheet } from "./CookingPreferencesSheet";
import { useFeedbackContextSnapshot } from "./FeedbackContext";
import { InventoryCard } from "./InventoryCard";
import { ItemDetailSheet } from "./ItemDetailSheet";
import { ProductCatalogView } from "./ProductCatalogView";
import { PullToRefreshIndicator, usePullToRefresh } from "./PullToRefresh";
import { QuickAddSpicesSheet } from "./QuickAddSpicesSheet";
import { ReceiptScannerSheet } from "./ReceiptScannerSheet";
import { RecipeDetailSheet } from "./RecipeDetailSheet";
import { RecipeGeneratorSheet } from "./RecipeGeneratorSheet";
import { RecipeImportSheet } from "./RecipeImportSheet";
import { RecipesView } from "./RecipesView";
import { WeeklyPlanAndShopView } from "./WeeklyPlanAndShopView";
import { formatCountdown, formatQuantity } from "@/lib/format";
import { computeWeeklyGroceryList, type PutAwayGroceryDraft } from "@/lib/grocery-list";
import {
  CATEGORY_LABELS,
  LOCATION_LABELS,
  type AddInventoryInput,
  type CookingPreferences,
  type CreateRecipeInput,
  type GeneratedRecipeDraft,
  type GroceryListState,
  type InventoryFilter,
  type InventoryItemWithProduct,
  type Product,
  type ProductCategory,
  type ReceiptScanRecord,
  type Recipe,
  type StorageLocation,
  type UpdateCookingPreferencesInput,
  type UpdateGroceryListStateInput,
  type WeeklyPlanItemWithRecipe,
} from "@/lib/types";

type ActiveTab = "inventory" | "recipes" | "plan" | "memory";

interface Counts {
  all: number;
  fridge: number;
  freezer: number;
  pantry: number;
  spices: number;
  expiring: number;
}

interface ToastState {
  message: string;
  undoInput?: AddInventoryInput;
}

interface PantryAppProps {
  initialItems: InventoryItemWithProduct[];
  initialProducts: Product[];
  initialScans: ReceiptScanRecord[];
  initialRecipes: Recipe[];
  initialPreferences: CookingPreferences;
  initialWeeklyPlan: WeeklyPlanItemWithRecipe[];
  initialGroceryState: GroceryListState;
  initialGeminiConfigured: boolean;
  storageMode: "supabase" | "sqlite";
  authEnabled: boolean;
  userEmail: string | null;
}

export function PantryApp({
  initialItems,
  initialProducts,
  initialScans,
  initialRecipes,
  initialPreferences,
  initialWeeklyPlan,
  initialGroceryState,
  initialGeminiConfigured,
  storageMode,
  authEnabled,
  userEmail,
}: PantryAppProps) {
  const router = useRouter();
  const [inventory, setItems] = useState<InventoryItemWithProduct[]>(initialItems);
  const [pendingDeletes, setPendingDeletes] = useState<string[]>([]);
  const inventoryRevision = useRef(0);
  const items = useMemo(
    () => inventory.filter((item) => !pendingDeletes.includes(item.id)),
    [inventory, pendingDeletes]
  );
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [recentScans, setRecentScans] = useState<ReceiptScanRecord[]>(initialScans);
  const [recipes, setRecipes] = useState<Recipe[]>(initialRecipes);
  const [preferences, setPreferences] = useState<CookingPreferences>(initialPreferences);
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlanItemWithRecipe[]>(initialWeeklyPlan);
  const [groceryState, setGroceryState] = useState<GroceryListState>(initialGroceryState);
  const [geminiConfigured, setGeminiConfigured] = useState(initialGeminiConfigured);
  const [activeTab, setActiveTab] = useState<ActiveTab>("inventory");
  const [filter, setFilter] = useState<InventoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [quickSpicesOpen, setQuickSpicesOpen] = useState(false);
  const [receiptSheetOpen, setReceiptSheetOpen] = useState(false);
  const [addInitialName, setAddInitialName] = useState("");
  const [addDefaultCategory, setAddDefaultCategory] = useState<ProductCategory | undefined>(
    undefined
  );
  const [selectedItem, setSelectedItem] = useState<InventoryItemWithProduct | null>(null);

  // Recipe & Planning modal states
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [recipeImportOpen, setRecipeImportOpen] = useState(false);
  const [recipeImportMode, setRecipeImportMode] = useState<"url" | "text" | "manual">("url");
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null);
  const [recipeGeneratorOpen, setRecipeGeneratorOpen] = useState(false);
  const [preferencesOpen, setPreferencesOpen] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const lastHiddenAtRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, undoInput?: AddInventoryInput) => {
    setToast({ message, undoInput });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshData = useCallback(async () => {
    let revision = inventoryRevision.current;
    const [invRes, prodRes, scanRes, recRes, prefRes, planRes] = await Promise.all([
      fetch("/api/inventory", { cache: "no-store" }),
      fetch("/api/products", { cache: "no-store" }),
      fetch("/api/receipts/scan", { cache: "no-store" }),
      fetch("/api/recipes", { cache: "no-store" }),
      fetch("/api/preferences", { cache: "no-store" }),
      fetch("/api/weekly-plan", { cache: "no-store" }),
    ]);

    if (
      invRes.status === 401 ||
      prodRes.status === 401 ||
      scanRes.status === 401 ||
      recRes.status === 401
    ) {
      window.location.reload();
      return;
    }

    if (!invRes.ok && !prodRes.ok) {
      throw new Error("Failed to refresh pantry");
    }

    if (invRes.ok) {
      let invData = (await invRes.json()) as { items: InventoryItemWithProduct[] };
      // A delete can finish while an older inventory snapshot is in flight.
      while (revision !== inventoryRevision.current) {
        revision = inventoryRevision.current;
        const latest = await fetch("/api/inventory", { cache: "no-store" });
        if (!latest.ok) throw new Error("Failed to refresh inventory");
        invData = await latest.json();
      }
      setItems(invData.items);
    }
    if (prodRes.ok) {
      const prodData = (await prodRes.json()) as { products: Product[] };
      setProducts(prodData.products);
    }
    if (scanRes.ok) {
      const scanData = (await scanRes.json()) as {
        geminiConfigured: boolean;
        recentScans: ReceiptScanRecord[];
      };
      setGeminiConfigured(scanData.geminiConfigured);
      setRecentScans(scanData.recentScans ?? []);
    }
    if (recRes.ok) {
      const recData = (await recRes.json()) as { recipes: Recipe[] };
      setRecipes(recData.recipes ?? []);
    }
    if (prefRes.ok) {
      const prefData = (await prefRes.json()) as { preferences: CookingPreferences };
      if (prefData.preferences) setPreferences(prefData.preferences);
    }
    if (planRes.ok) {
      const planData = (await planRes.json()) as {
        items: WeeklyPlanItemWithRecipe[];
        groceryState: GroceryListState;
      };
      setWeeklyPlan(planData.items ?? []);
      if (planData.groceryState) setGroceryState(planData.groceryState);
    }
  }, []);

  const handlePullRefresh = useCallback(async () => {
    try {
      await refreshData();
      router.refresh();
    } catch {
      showToast("Couldn't refresh — check your connection");
    }
  }, [refreshData, router, showToast]);

  const handleManualRefresh = useCallback(async () => {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    const startedAt = Date.now();
    try {
      await refreshData();
      router.refresh();
      showToast("Pantry refreshed");
    } catch {
      showToast("Couldn't refresh — check your connection");
    } finally {
      const remaining = Math.max(0, 350 - (Date.now() - startedAt));
      window.setTimeout(() => setManualRefreshing(false), remaining);
    }
  }, [manualRefreshing, refreshData, router, showToast]);

  const anySheetOpen =
    addSheetOpen ||
    quickSpicesOpen ||
    receiptSheetOpen ||
    selectedItem !== null ||
    selectedRecipe !== null ||
    recipeImportOpen ||
    recipeGeneratorOpen ||
    preferencesOpen;

  const pullToRefresh = usePullToRefresh({
    onRefresh: handlePullRefresh,
    disabled: anySheetOpen,
  });

  // Lock background scroll while a bottom sheet is open so mobile touch scrolling stays inside the sheet
  useEffect(() => {
    if (!anySheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [anySheetOpen]);

  // Silently refresh when returning to the Home Screen app after being away for 30+ seconds
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        lastHiddenAtRef.current = Date.now();
      } else if (document.visibilityState === "visible" && lastHiddenAtRef.current !== null) {
        const awayMs = Date.now() - lastHiddenAtRef.current;
        lastHiddenAtRef.current = null;
        if (awayMs >= 30_000) {
          void refreshData().catch(() => {});
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [refreshData]);

  const counts: Counts = useMemo(() => {
    return {
      all: items.length,
      fridge: items.filter((i) => i.location === "fridge").length,
      freezer: items.filter((i) => i.location === "freezer").length,
      pantry: items.filter((i) => i.location === "pantry" && i.product.category !== "spices")
        .length,
      spices: items.filter((i) => i.product.category === "spices").length,
      expiring: items.filter(
        (i) =>
          i.freshnessStatus === "expired" ||
          i.freshnessStatus === "urgent" ||
          i.freshnessStatus === "soon"
      ).length,
    };
  }, [items]);

  const trimmedQuery = searchQuery.trim();

  // Search matches across the ENTIRE pantry so "Do I have X?" always checks every location
  const searchMatchesAllLocations = useMemo(() => {
    if (!trimmedQuery) return items;
    const tokens = trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((item) => {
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
      return tokens.every((t) => haystack.includes(t));
    });
  }, [items, trimmedQuery]);

  const visibleItems = useMemo(() => {
    const base = trimmedQuery ? searchMatchesAllLocations : items;
    if (filter === "all") return base;
    if (filter === "expiring") {
      return base.filter(
        (i) =>
          i.freshnessStatus === "expired" ||
          i.freshnessStatus === "urgent" ||
          i.freshnessStatus === "soon"
      );
    }
    if (filter === "spices") {
      return base
        .filter((i) => i.product.category === "spices")
        .sort((a, b) => a.product.name.localeCompare(b.product.name));
    }
    if (filter === "pantry") {
      return base.filter((i) => i.location === "pantry" && i.product.category !== "spices");
    }
    return base.filter((i) => i.location === filter);
  }, [items, searchMatchesAllLocations, trimmedQuery, filter]);

  const openSheet = addSheetOpen
    ? "add_item"
    : quickSpicesOpen
    ? "quick_spices"
    : receiptSheetOpen
    ? "receipt_scanner"
    : recipeImportOpen
    ? "recipe_import"
    : recipeGeneratorOpen
    ? "recipe_generator"
    : preferencesOpen
    ? "cooking_preferences"
    : selectedRecipe
    ? "recipe_detail"
    : selectedItem
    ? "item_detail"
    : "none";

  useFeedbackContextSnapshot("pantry", {
    activeTab,
    filter,
    searchActive: Boolean(trimmedQuery),
    visibleCount: visibleItems.length,
    totalItems: items.length,
    totalProducts: products.length,
    totalRecipes: recipes.length,
    weeklyPlanCount: weeklyPlan.length,
    expiringCount: counts.expiring,
    openSheet,
    ...(selectedItem ? { selectedItemLocation: selectedItem.location } : {}),
  });

  async function handleAddItem(input: AddInventoryInput) {
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Failed to add item");
    }
    const { item } = (await res.json()) as { item: InventoryItemWithProduct };
    await refreshData();
    showToast(
      `Added ${item.product.name} to ${
        item.product.category === "spices" ? "Spices" : LOCATION_LABELS[item.location]
      } (${formatCountdown(item.daysUntilExpiration)})`
    );
  }

  async function handleAdjustQuantity(item: InventoryItemWithProduct, delta: number) {
    const nextQty = Number((item.quantity + delta).toFixed(2));
    if (nextQty <= 0) {
      await handleDelete(item);
      return;
    }

    const res = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: nextQty }),
    });
    if (res.ok) {
      await refreshData();
    }
  }

  async function handleMarkOpened(item: InventoryItemWithProduct) {
    const res = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "open" }),
    });
    if (!res.ok) {
      showToast("Could not open item");
      return false;
    }
    const data = (await res.json()) as {
      item: InventoryItemWithProduct;
      movedToFridge: boolean;
    };
    await refreshData();
    const moveNote = data.movedToFridge ? " · Moved to Fridge" : "";
    showToast(
      `Opened ${data.item.product.name}${moveNote} (${formatCountdown(
        data.item.daysUntilExpiration
      )})`
    );
    return true;
  }

  async function handleMoveLocation(
    item: InventoryItemWithProduct,
    toLocation: StorageLocation
  ) {
    const res = await fetch(`/api/inventory/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "move", toLocation }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { item: InventoryItemWithProduct };
    await refreshData();
    showToast(
      `Moved ${data.item.product.name} to ${LOCATION_LABELS[toLocation]} (${formatCountdown(
        data.item.daysUntilExpiration
      )})`
    );
  }

  async function handleSaveItem(
    id: string,
    updates: Record<string, unknown>,
    productUpdates?: Record<string, unknown>
  ) {
    const target = items.find((i) => i.id === id);
    await fetch(`/api/inventory/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });

    if (productUpdates && target) {
      await fetch(`/api/products/${target.productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(productUpdates),
      });
    }

    await refreshData();
    showToast("Saved changes");
  }

  async function handleDelete(item: InventoryItemWithProduct) {
    if (pendingDeletes.includes(item.id)) return;
    setPendingDeletes((ids) => [...ids, item.id]);
    setSelectedItem((selected) => selected?.id === item.id ? null : selected);
    try {
      const res = await fetch(`/api/inventory/${item.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      inventoryRevision.current += 1;
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch {
      showToast(`Couldn't mark ${item.product.name} as used up. Try again.`);
      return;
    } finally {
      setPendingDeletes((ids) => ids.filter((id) => id !== item.id));
    }
    showToast(`Marked ${item.product.name} as used up`, {
      name: item.product.name,
      productId: item.productId,
      quantity: item.quantity,
      unit: item.unit,
      location: item.location,
      isOpened: item.isOpened,
      openedAt: item.openedAt,
      addedAt: item.addedAt,
      printedExpirationDate: item.printedExpirationDate,
      effectiveExpirationDate: item.effectiveExpirationDate,
      notes: item.notes,
    });
  }

  async function handleSeedSample() {
    setSeeding(true);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      if (res.ok) {
        await refreshData();
        showToast("Loaded sample pantry so you can try opening, moving, and searching items!");
      }
    } finally {
      setSeeding(false);
    }
  }

  function openAddModal(prefill = "", categoryOverride?: ProductCategory) {
    setAddInitialName(prefill);
    setAddDefaultCategory(categoryOverride ?? (filter === "spices" ? "spices" : undefined));
    setAddSheetOpen(true);
  }

  // --- Recipe, Preferences & Weekly Plan Handlers ---

  const allRecipeCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of recipes) {
      for (const c of r.categories) set.add(c);
    }
    return Array.from(set).sort();
  }, [recipes]);

  const remainingGroceryCount = useMemo(() => {
    const computed = computeWeeklyGroceryList({
      planItems: weeklyPlan,
      inventory: items,
      groceryState,
    });
    return Math.max(0, computed.summary.needToBuyCount - computed.summary.checkedCount);
  }, [weeklyPlan, items, groceryState]);

  async function handleSaveRecipe(
    input: CreateRecipeInput,
    options: { editingId?: string; addToWeeklyPlan: boolean }
  ) {
    let saved: Recipe;
    if (options.editingId) {
      const res = await fetch(`/api/recipes/${options.editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { recipe?: Recipe; error?: string };
      if (!res.ok || !data.recipe) {
        throw new Error(data.error || "Failed to update recipe");
      }
      saved = data.recipe;
      setRecipes((prev) => prev.map((r) => (r.id === saved.id ? saved : r)));
      if (selectedRecipe?.id === saved.id) setSelectedRecipe(saved);
      setWeeklyPlan((prev) =>
        prev.map((entry) => (entry.recipeId === saved.id ? { ...entry, recipe: saved } : entry))
      );
      showToast(`Updated "${saved.title}"`);
    } else {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { recipe?: Recipe; error?: string };
      if (!res.ok || !data.recipe) {
        throw new Error(data.error || "Failed to save recipe");
      }
      saved = data.recipe;
      upsertBookRecipe(saved);

      if (options.addToWeeklyPlan) {
        await handleAddRecipeToWeeklyPlan(saved, saved.servings);
        showToast(`Saved "${saved.title}" & added to This Week`);
      } else {
        showToast(`Saved "${saved.title}" to Recipe Book`);
      }
    }
  }

  function upsertBookRecipe(recipe: Recipe) {
    if (!recipe.inBook) return;
    setRecipes((prev) => {
      const exists = prev.some((r) => r.id === recipe.id);
      if (exists) {
        return prev.map((r) => (r.id === recipe.id ? recipe : r));
      }
      return [recipe, ...prev];
    });
  }

  async function handleSaveRecipeToBook(recipe: Recipe): Promise<Recipe> {
    if (recipe.inBook) return recipe;
    const res = await fetch(`/api/recipes/${recipe.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inBook: true }),
    });
    const data = (await res.json()) as { recipe?: Recipe; error?: string };
    if (!res.ok || !data.recipe) {
      throw new Error(data.error || "Failed to save recipe to Recipe Book");
    }
    const promoted = data.recipe;
    upsertBookRecipe(promoted);
    setWeeklyPlan((prev) =>
      prev.map((entry) => (entry.recipeId === promoted.id ? { ...entry, recipe: promoted } : entry))
    );
    if (selectedRecipe?.id === promoted.id) {
      setSelectedRecipe(promoted);
    }
    showToast(`Saved "${promoted.title}" to Recipe Book`);
    return promoted;
  }

  async function createGeneratedRecipeRecord(
    draft: GeneratedRecipeDraft,
    inBook: boolean
  ): Promise<Recipe> {
    const res = await fetch("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: draft.title,
        description: draft.description,
        categories: draft.categories,
        servings: draft.servings,
        prepMinutes: draft.prepMinutes,
        cookMinutes: draft.cookMinutes,
        ingredients: draft.ingredients,
        instructions: draft.instructions,
        sourceType: "ai_generated",
        sourceUrl: null,
        sourceName: draft.sourceName,
        inBook,
        notes: draft.whyThisFits,
      }),
    });
    const data = (await res.json()) as { recipe?: Recipe; error?: string };
    if (!res.ok || !data.recipe) {
      throw new Error(data.error || "Failed to save generated recipe");
    }
    return data.recipe;
  }

  async function handleAddGeneratedDraftToPlan(
    draft: GeneratedRecipeDraft,
    existingRecipeId?: string
  ): Promise<Recipe> {
    if (existingRecipeId) {
      const existing =
        recipes.find((r) => r.id === existingRecipeId) ??
        weeklyPlan.find((w) => w.recipeId === existingRecipeId)?.recipe;
      if (existing) {
        await handleAddRecipeToWeeklyPlan(existing, draft.servings || existing.servings);
        return existing;
      }
    }

    const created = await createGeneratedRecipeRecord(draft, false);
    if (created.inBook) {
      upsertBookRecipe(created);
    }
    await handleAddRecipeToWeeklyPlan(created, draft.servings || created.servings);
    return created;
  }

  async function handleSaveGeneratedDraftToBook(
    draft: GeneratedRecipeDraft,
    existingRecipeId?: string
  ): Promise<Recipe> {
    if (existingRecipeId) {
      const existingPlanRecipe = weeklyPlan.find((w) => w.recipeId === existingRecipeId)?.recipe;
      if (existingPlanRecipe) {
        return handleSaveRecipeToBook(existingPlanRecipe);
      }
      const res = await fetch(`/api/recipes/${existingRecipeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inBook: true }),
      });
      const data = (await res.json()) as { recipe?: Recipe; error?: string };
      if (res.ok && data.recipe) {
        upsertBookRecipe(data.recipe);
        setWeeklyPlan((prev) =>
          prev.map((entry) =>
            entry.recipeId === data.recipe!.id ? { ...entry, recipe: data.recipe! } : entry
          )
        );
        showToast(`Saved "${data.recipe.title}" to Recipe Book`);
        return data.recipe;
      }
    }

    const saved = await createGeneratedRecipeRecord(draft, true);
    upsertBookRecipe(saved);
    showToast(`Saved "${saved.title}" to Recipe Book`);
    return saved;
  }

  async function handleToggleFavoriteRecipe(recipe: Recipe) {
    const nextFav = !recipe.isFavorite;
    const nextInBook = nextFav ? true : recipe.inBook;
    const optimistic: Recipe = { ...recipe, isFavorite: nextFav, inBook: nextInBook };
    if (nextInBook) {
      upsertBookRecipe(optimistic);
    }
    setWeeklyPlan((prev) =>
      prev.map((entry) => (entry.recipeId === recipe.id ? { ...entry, recipe: optimistic } : entry))
    );
    if (selectedRecipe?.id === recipe.id) {
      setSelectedRecipe(optimistic);
    }
    const res = await fetch(`/api/recipes/${recipe.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite: nextFav, ...(nextFav && !recipe.inBook ? { inBook: true } : {}) }),
    });
    if (!res.ok) {
      await refreshData();
    }
  }

  async function handleDeleteRecipe(id: string) {
    const res = await fetch(`/api/recipes/${id}`, { method: "DELETE" });
    if (res.ok) {
      setRecipes((prev) => prev.filter((r) => r.id !== id));
      setWeeklyPlan((prev) => prev.filter((entry) => entry.recipeId !== id));
      showToast("Recipe deleted");
    }
  }

  async function handleSavePreferences(updates: UpdateCookingPreferencesInput) {
    const res = await fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    const data = (await res.json()) as { preferences?: CookingPreferences; error?: string };
    if (res.ok && data.preferences) {
      setPreferences(data.preferences);
      showToast("Cooking profile saved");
    }
  }

  async function handleAddRecipeToWeeklyPlan(recipe: Recipe, servings?: number) {
    const res = await fetch("/api/weekly-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipeId: recipe.id,
        servings: servings ?? recipe.servings ?? preferences.defaultServingsPerRecipe ?? 2,
      }),
    });
    const data = (await res.json()) as { item?: WeeklyPlanItemWithRecipe };
    if (res.ok && data.item) {
      setWeeklyPlan((prev) => [...prev, data.item!]);
      showToast(`Added "${recipe.title}" to This Week`);
    }
  }

  async function handleUpdateWeeklyPlanItem(
    id: string,
    updates: Partial<{ servings: number; cooked: boolean; label: string | null }>
  ) {
    setWeeklyPlan((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, ...updates } : entry))
    );
    const res = await fetch(`/api/weekly-plan/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      await refreshData();
    }
  }

  async function handleRemoveWeeklyPlanItem(id: string) {
    setWeeklyPlan((prev) => prev.filter((entry) => entry.id !== id));
    const res = await fetch(`/api/weekly-plan/${id}`, { method: "DELETE" });
    if (!res.ok) {
      await refreshData();
    }
  }

  async function handleClearWeeklyPlan() {
    const res = await fetch("/api/weekly-plan", { method: "DELETE" });
    if (res.ok) {
      setWeeklyPlan([]);
      setGroceryState((prev) => ({
        ...prev,
        checkedKeys: [],
        alreadyHaveKeys: [],
        manualItems: prev.manualItems.filter((m) => !m.checked),
      }));
      showToast("Cleared weekly plan for a fresh week");
    }
  }

  async function handleUpdateGroceryState(updates: UpdateGroceryListStateInput) {
    setGroceryState((prev) => ({
      ...prev,
      checkedKeys: updates.checkedKeys ?? prev.checkedKeys,
      alreadyHaveKeys: updates.alreadyHaveKeys ?? prev.alreadyHaveKeys,
      manualItems: updates.manualItems ?? prev.manualItems,
      updatedAt: new Date().toISOString(),
    }));

    const res = await fetch("/api/grocery-list", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      const data = (await res.json()) as { groceryState?: GroceryListState };
      if (data.groceryState) setGroceryState(data.groceryState);
    } else {
      await refreshData();
    }
  }

  async function handlePutAwayGroceries(selectedDrafts: PutAwayGroceryDraft[]) {
    const batchItems: AddInventoryInput[] = selectedDrafts
      .filter((d) => d.name.trim().length > 0)
      .map((d) => ({
        name: d.name.trim(),
        productId: d.productId,
        quantity: d.quantity > 0 ? d.quantity : 1,
        unit: d.unit.trim() || "item",
        location: d.location,
        category: d.category,
      }));

    if (batchItems.length === 0) return;

    const batchRes = await fetch("/api/inventory/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: batchItems }),
    });
    const batchData = (await batchRes.json().catch(() => ({}))) as {
      addedCount?: number;
      error?: string;
    };
    if (!batchRes.ok) {
      throw new Error(batchData.error || "Failed to add groceries to pantry");
    }

    const putAwayRecipeKeys = new Set(
      selectedDrafts
        .filter((d) => d.sourceKind === "recipe" && d.groceryKey)
        .map((d) => d.groceryKey!.toLowerCase())
    );
    const putAwayManualIds = new Set(
      selectedDrafts
        .filter((d) => d.sourceKind === "manual" && d.manualItemId)
        .map((d) => d.manualItemId!)
    );

    const nextCheckedKeys = groceryState.checkedKeys.filter(
      (k) => !putAwayRecipeKeys.has(k.toLowerCase())
    );
    const nextManualItems = groceryState.manualItems.filter(
      (m) => !putAwayManualIds.has(m.id)
    );

    await handleUpdateGroceryState({
      checkedKeys: nextCheckedKeys,
      manualItems: nextManualItems,
    });
    await refreshData();

    const addedCount = batchData.addedCount ?? batchItems.length;
    const locationsUsed = Array.from(new Set(batchItems.map((i) => LOCATION_LABELS[i.location!])));
    const locSummary =
      locationsUsed.length === 1
        ? locationsUsed[0]
        : locationsUsed.length === 2
        ? `${locationsUsed[0]} & ${locationsUsed[1]}`
        : "your pantry";
    showToast(
      `Added ${addedCount} ${addedCount === 1 ? "item" : "items"} to ${locSummary}`
    );
  }

  const filterTabs: { id: InventoryFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "expiring", label: "Expiring", count: counts.expiring },
    { id: "fridge", label: "Fridge", count: counts.fridge },
    { id: "pantry", label: "Pantry", count: counts.pantry },
    { id: "freezer", label: "Freezer", count: counts.freezer },
    { id: "spices", label: "Spices", count: counts.spices },
  ];

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col pb-[calc(7.5rem+env(safe-area-inset-bottom))]">
      {/* Sticky Top Header & Instant Search */}
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-[#FAF9F6]/95 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold tracking-tight text-stone-900 sm:text-xl">
              Digital Pantry
            </h1>
            <p className="truncate text-xs text-stone-500">
              {counts.all} {counts.all === 1 ? "item" : "items"} tracked
              {counts.expiring > 0 && (
                <span className="ml-1.5 font-semibold text-amber-700">
                  · {counts.expiring} expiring soon
                </span>
              )}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={manualRefreshing || pullToRefresh.isRefreshing}
              aria-label="Refresh pantry"
              title="Refresh pantry"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-stone-200/90 bg-white text-stone-600 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:bg-stone-100 active:scale-95 disabled:opacity-70 sm:h-10 sm:w-10"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  manualRefreshing || pullToRefresh.isRefreshing
                    ? "animate-spin text-[#1B4332]"
                    : ""
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => setReceiptSheetOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-[#1B4332] transition hover:bg-emerald-100 active:scale-95 sm:h-10 sm:px-3.5"
            >
              <Camera className="h-4 w-4" />
              Scan
            </button>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1B4332] px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#143326] active:scale-95 sm:h-10 sm:px-4"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </div>

        {/* Instant "Do I have X?" search bar */}
        {activeTab === "inventory" && (
          <>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Check if you have something… e.g. oat milk, cumin"
                className="w-full rounded-2xl border border-stone-200/90 bg-white py-2.5 pr-9 pl-10 text-base text-stone-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)] placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus:outline-none sm:text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter Pills */}
            <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
              {filterTabs.map((tab) => {
                const isActive = filter === tab.id;
                const isExpiringHighlight = tab.id === "expiring" && tab.count > 0 && !isActive;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-stone-900 text-white"
                        : isExpiringHighlight
                        ? "bg-amber-100/80 text-amber-900 hover:bg-amber-100"
                        : "bg-stone-200/60 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[11px] ${
                        isActive ? "text-stone-300" : "opacity-70"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </header>

      {/* Pull-to-refresh indicator (works in iOS/Android standalone Home Screen mode) */}
      <PullToRefreshIndicator {...pullToRefresh} />

      {/* Main Content */}
      <main className="flex-1 px-4 pt-3">
        {activeTab === "recipes" ? (
          <RecipesView
            recipes={recipes}
            inventory={items}
            weeklyPlan={weeklyPlan}
            preferences={preferences}
            onSelectRecipe={(recipe) => setSelectedRecipe(recipe)}
            onOpenImport={(mode = "url") => {
              setEditingRecipe(null);
              setRecipeImportMode(mode);
              setRecipeImportOpen(true);
            }}
            onOpenGenerate={() => setRecipeGeneratorOpen(true)}
            onToggleFavorite={handleToggleFavoriteRecipe}
            onAddToWeeklyPlan={(recipe) => handleAddRecipeToWeeklyPlan(recipe)}
          />
        ) : activeTab === "plan" ? (
          <WeeklyPlanAndShopView
            planItems={weeklyPlan}
            recipes={recipes}
            inventory={items}
            products={products}
            preferences={preferences}
            groceryState={groceryState}
            onOpenGenerate={() => setRecipeGeneratorOpen(true)}
            onOpenPreferences={() => setPreferencesOpen(true)}
            onSelectRecipe={(recipe) => setSelectedRecipe(recipe)}
            onAddRecipeToPlan={(recipe) => handleAddRecipeToWeeklyPlan(recipe)}
            onSaveRecipeToBook={async (recipe) => {
              await handleSaveRecipeToBook(recipe);
            }}
            onUpdatePlanItem={handleUpdateWeeklyPlanItem}
            onRemovePlanItem={handleRemoveWeeklyPlanItem}
            onClearWeek={handleClearWeeklyPlan}
            onUpdateGroceryState={handleUpdateGroceryState}
            onPutAwayGroceries={handlePutAwayGroceries}
            onNotify={(msg) => showToast(msg)}
          />
        ) : activeTab === "memory" ? (
          <ProductCatalogView
            products={products}
            recentScans={recentScans}
            geminiConfigured={geminiConfigured}
            storageMode={storageMode}
            authEnabled={authEnabled}
            userEmail={userEmail}
            onQuickAddProduct={(productName) => openAddModal(productName)}
            onOpenReceiptScanner={() => setReceiptSheetOpen(true)}
            onImported={async ({ productsImported, itemsImported, recipesImported }) => {
              await refreshData();
              const recipePart =
                recipesImported && recipesImported > 0
                  ? `, ${recipesImported} ${recipesImported === 1 ? "recipe" : "recipes"}`
                  : "";
              showToast(
                `Imported ${itemsImported} ${itemsImported === 1 ? "item" : "items"}, ${productsImported} products${recipePart}`
              );
            }}
          />
        ) : (
          <div className="space-y-3">
            {/* Instant "Do I have X?" answer card when searching */}
            {trimmedQuery && (
              <div
                className={`rounded-2xl border px-3.5 py-3 text-xs ${
                  searchMatchesAllLocations.length > 0
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                    : "border-stone-200 bg-white text-stone-700"
                }`}
              >
                {searchMatchesAllLocations.length > 0 ? (
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <div>
                      <span className="font-semibold">
                        Yes — found {searchMatchesAllLocations.length}{" "}
                        {searchMatchesAllLocations.length === 1 ? "match" : "matches"} for &ldquo;
                        {trimmedQuery}&rdquo;:
                      </span>{" "}
                      {searchMatchesAllLocations
                        .slice(0, 3)
                        .map(
                          (m) =>
                            `${formatQuantity(m.quantity, m.unit)} ${m.product.name} (${
                              LOCATION_LABELS[m.location]
                            })`
                        )
                        .join(", ")}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-stone-400" />
                      <span>
                        No <span className="font-semibold">&ldquo;{trimmedQuery}&rdquo;</span> in
                        your pantry right now.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddModal(trimmedQuery)}
                      className="shrink-0 rounded-xl bg-[#1B4332] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      + Add it
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quick-Add Spices action bar when viewing the Spices section */}
            {filter === "spices" && !trimmedQuery && visibleItems.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-orange-200/70 bg-orange-50/60 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-orange-950">Spices & Seasonings</p>
                  <p className="text-[11px] text-orange-800/80">Sorted A–Z for quick cabinet checks</p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickSpicesOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-orange-900 shadow-xs ring-1 ring-orange-200/90 transition hover:bg-orange-100/70 active:scale-95"
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  Quick-Add
                </button>
              </div>
            )}

            {/* Empty State (Brand new pantry, unless browsing Spices directly) */}
            {items.length === 0 && filter !== "spices" ? (
              <div className="mt-4 rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-xs">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-[#1B4332]">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="mt-3 text-base font-bold text-stone-900">
                  Your Digital Pantry is ready
                </h2>
                <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-stone-500">
                  Add items from your fridge, freezer, and pantry. Shelf life is inferred
                  automatically and updates when you open or freeze something.
                </p>

                <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    onClick={() => setReceiptSheetOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#1B4332] px-5 py-3 text-xs font-semibold text-white hover:bg-[#143326]"
                  >
                    <Camera className="h-4 w-4" />
                    Scan a Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddModal()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-5 py-3 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                  >
                    <Plus className="h-4 w-4" />
                    Add Manually
                  </button>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedSample}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-stone-50 px-5 py-3 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                  >
                    {seeding ? "Loading..." : "Load Sample"}
                  </button>
                </div>
              </div>
            ) : visibleItems.length === 0 ? (
              filter === "spices" && !trimmedQuery ? (
                <div className="rounded-2xl border border-dashed border-orange-200 bg-orange-50/40 p-7 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-100/80 text-orange-700">
                    <ListChecks className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-bold text-stone-800">
                    Stock your Spice Rack
                  </p>
                  <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-stone-500">
                    Keep spices and seasonings separate from everyday pantry staples so you can check
                    what you have in seconds.
                  </p>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      onClick={() => setQuickSpicesOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#143326]"
                    >
                      <ListChecks className="h-4 w-4" />
                      Quick-Add Common Spices
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddModal("", "spices")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                    >
                      <Plus className="h-4 w-4" />
                      Add Custom Spice
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 p-8 text-center">
                  <p className="text-sm font-semibold text-stone-700">
                    Nothing in{" "}
                    {filter === "expiring"
                      ? "Expiring Soon"
                      : filter === "spices"
                      ? "Spices & Seasonings"
                      : filter}
                    {trimmedQuery ? ` matching "${trimmedQuery}"` : ""}
                  </p>
                  {filter !== "all" && (
                    <button
                      type="button"
                      onClick={() => setFilter("all")}
                      className="mt-3 rounded-xl bg-stone-100 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200"
                    >
                      Show all locations
                    </button>
                  )}
                </div>
              )
            ) : (
              <div className="space-y-2.5">
                {visibleItems.map((item) => (
                  <InventoryCard
                    key={item.id}
                    item={item}
                    onSelect={(it) => setSelectedItem(it)}
                    onAdjustQuantity={handleAdjustQuantity}
                    onMarkOpened={async item => { await handleMarkOpened(item); }}
                    onMoveLocation={handleMoveLocation}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Toast Notification with Optional Undo */}
      {toast && (
        <div className="fixed right-4 bottom-[calc(7.5rem+env(safe-area-inset-bottom))] left-4 z-40 mx-auto max-w-md">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-stone-900 px-4 py-3 text-xs font-medium text-white shadow-lg">
            <span className="leading-snug">{toast.message}</span>
            {toast.undoInput && (
              <button
                type="button"
                onClick={async () => {
                  const restore = toast.undoInput;
                  setToast(null);
                  if (restore) {
                    await handleAddItem(restore);
                  }
                }}
                className="shrink-0 rounded-lg bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-300 hover:bg-emerald-500/30"
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (4 tabs) */}
      <nav className="fixed right-0 bottom-0 left-0 z-30 border-t border-stone-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto grid max-w-xl grid-cols-4 px-2 py-2">
          <button
            type="button"
            onClick={() => setActiveTab("inventory")}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === "inventory" ? "text-[#1B4332]" : "text-stone-400 hover:text-stone-600"
            }`}
          >
            <Package className="h-5 w-5" />
            <span>Pantry</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("recipes")}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === "recipes" ? "text-[#1B4332]" : "text-stone-400 hover:text-stone-600"
            }`}
          >
            <ChefHat className="h-5 w-5" />
            <span>Recipes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("plan")}
            className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === "plan" ? "text-[#1B4332]" : "text-stone-400 hover:text-stone-600"
            }`}
          >
            <div className="relative">
              <ShoppingCart className="h-5 w-5" />
              {remainingGroceryCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[#1B4332] px-1 text-[9px] font-bold text-white">
                  {remainingGroceryCount > 99 ? "99+" : remainingGroceryCount}
                </span>
              )}
            </div>
            <span>Plan &amp; Shop</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("memory")}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
              activeTab === "memory" ? "text-[#1B4332]" : "text-stone-400 hover:text-stone-600"
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span>Memory</span>
          </button>
        </div>
      </nav>

      {/* Modals / Bottom Sheets */}
      <AddItemSheet
        open={addSheetOpen}
        initialName={addInitialName}
        defaultCategory={addDefaultCategory}
        geminiConfigured={geminiConfigured}
        onClose={() => setAddSheetOpen(false)}
        onAdded={handleAddItem}
      />

      <QuickAddSpicesSheet
        open={quickSpicesOpen}
        existingItems={items}
        onClose={() => setQuickSpicesOpen(false)}
        onAdded={async (addedCount) => {
          await refreshData();
          setFilter("spices");
          showToast(
            `Added ${addedCount} ${addedCount === 1 ? "spice" : "spices"} to Spices & Seasonings`
          );
        }}
        onAddCustomSpice={(prefill) => openAddModal(prefill ?? "", "spices")}
      />

      <ReceiptScannerSheet
        open={receiptSheetOpen}
        geminiConfigured={geminiConfigured}
        onClose={() => setReceiptSheetOpen(false)}
        onCommitted={async ({ addedCount, storeName }) => {
          await refreshData();
          setActiveTab("inventory");
          showToast(
            `Added ${addedCount} ${addedCount === 1 ? "item" : "items"}${
              storeName ? ` from ${storeName}` : " from receipt"
            }`
          );
        }}
      />

      <ItemDetailSheet
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onSaveItem={handleSaveItem}
        onMarkOpened={async item => { await handleMarkOpened(item); }}
        onMoveLocation={handleMoveLocation}
        onDelete={handleDelete}
      />

      <RecipeDetailSheet
        recipe={selectedRecipe}
        onUseAll={handleDelete}
        onOpenItem={async item => {
          if (!await handleMarkOpened(item)) throw new Error("Open failed");
        }}
        inventory={items}
        isPlanned={
          selectedRecipe !== null &&
          weeklyPlan.some((entry) => entry.recipeId === selectedRecipe.id)
        }
        onClose={() => setSelectedRecipe(null)}
        onEdit={(recipe) => {
          setSelectedRecipe(null);
          setEditingRecipe(recipe);
          setRecipeImportMode("manual");
          setRecipeImportOpen(true);
        }}
        onDelete={handleDeleteRecipe}
        onToggleFavorite={handleToggleFavoriteRecipe}
        onAddToWeeklyPlan={handleAddRecipeToWeeklyPlan}
        onSaveToBook={async (recipe) => {
          await handleSaveRecipeToBook(recipe);
        }}
      />

      <RecipeImportSheet
        open={recipeImportOpen}
        initialMode={recipeImportMode}
        editingRecipe={editingRecipe}
        existingCategories={allRecipeCategories}
        preferredStores={preferences.preferredStores}
        onClose={() => {
          setRecipeImportOpen(false);
          setEditingRecipe(null);
        }}
        onSave={handleSaveRecipe}
      />

      <RecipeGeneratorSheet
        open={recipeGeneratorOpen}
        preferences={preferences}
        inventory={items}
        geminiConfigured={geminiConfigured}
        onClose={() => setRecipeGeneratorOpen(false)}
        onOpenPreferences={() => setPreferencesOpen(true)}
        onAddDraftToPlan={handleAddGeneratedDraftToPlan}
        onSaveDraftToBook={handleSaveGeneratedDraftToBook}
        onFinishAndViewGroceryList={() => {
          setActiveTab("plan");
          showToast("Weekly menu & grocery list updated!");
        }}
      />

      <CookingPreferencesSheet
        open={preferencesOpen}
        preferences={preferences}
        onClose={() => setPreferencesOpen(false)}
        onSave={handleSavePreferences}
      />
    </div>
  );
}
