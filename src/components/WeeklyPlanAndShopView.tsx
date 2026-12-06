"use client";

import { useMemo, useState } from "react";
import {
  BookmarkPlus,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  Settings2,
  ShoppingCart,
  Sparkles,
  Store,
  Trash2,
  X,
} from "lucide-react";
import {
  buildPutAwayDraftsFromCheckedGroceries,
  computeWeeklyGroceryList,
  formatGroceryListAsText,
  type PutAwayGroceryDraft,
} from "@/lib/grocery-list";
import { inferShelfLifeFromName } from "@/lib/shelf-life";
import { PutAwayGroceriesSheet } from "./PutAwayGroceriesSheet";
import {
  CATEGORY_LABELS,
  LOCATION_LABELS,
  type CookingPreferences,
  type GroceryListState,
  type InventoryItemWithProduct,
  type ManualGroceryItem,
  type Product,
  type ProductCategory,
  type Recipe,
  type UpdateGroceryListStateInput,
  type WeeklyPlanItemWithRecipe,
} from "@/lib/types";

interface WeeklyPlanAndShopViewProps {
  planItems: WeeklyPlanItemWithRecipe[];
  recipes: Recipe[];
  inventory: InventoryItemWithProduct[];
  products: Product[];
  preferences: CookingPreferences;
  groceryState: GroceryListState;
  onOpenGenerate: () => void;
  onOpenPreferences: () => void;
  onSelectRecipe: (recipe: Recipe) => void;
  onAddRecipeToPlan: (recipe: Recipe) => Promise<void>;
  onSaveRecipeToBook: (recipe: Recipe) => Promise<void>;
  onUpdatePlanItem: (
    id: string,
    updates: Partial<{ servings: number; cooked: boolean; label: string | null }>
  ) => Promise<void>;
  onRemovePlanItem: (id: string) => Promise<void>;
  onClearWeek: () => Promise<void>;
  onUpdateGroceryState: (updates: UpdateGroceryListStateInput) => Promise<void>;
  onPutAwayGroceries: (selectedDrafts: PutAwayGroceryDraft[]) => Promise<void>;
  onNotify: (message: string) => void;
}

export function WeeklyPlanAndShopView({
  planItems,
  recipes,
  inventory,
  products,
  preferences,
  groceryState,
  onOpenGenerate,
  onOpenPreferences,
  onSelectRecipe,
  onAddRecipeToPlan,
  onSaveRecipeToBook,
  onUpdatePlanItem,
  onRemovePlanItem,
  onClearWeek,
  onUpdateGroceryState,
  onPutAwayGroceries,
  onNotify,
}: WeeklyPlanAndShopViewProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [showInPantry, setShowInPantry] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualCategory, setManualCategory] = useState<ProductCategory | "auto">("auto");
  const [confirmClear, setConfirmClear] = useState(false);
  const [savingToBookId, setSavingToBookId] = useState<string | null>(null);
  const [putAwayOpen, setPutAwayOpen] = useState(false);
  const [putAwayDrafts, setPutAwayDrafts] = useState<PutAwayGroceryDraft[]>([]);

  const groceryList = useMemo(
    () =>
      computeWeeklyGroceryList({
        planItems,
        inventory,
        groceryState,
      }),
    [planItems, inventory, groceryState]
  );

  const filteredPickerRecipes = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.categories.some((c) => c.toLowerCase().includes(q))
    );
  }, [recipes, pickerQuery]);

  async function toggleCheckedKey(key: string) {
    const exists = groceryState.checkedKeys.some((k) => k.toLowerCase() === key.toLowerCase());
    const next = exists
      ? groceryState.checkedKeys.filter((k) => k.toLowerCase() !== key.toLowerCase())
      : [...groceryState.checkedKeys, key];
    await onUpdateGroceryState({ checkedKeys: next });
  }

  async function toggleAlreadyHaveKey(key: string) {
    const exists = groceryState.alreadyHaveKeys.some(
      (k) => k.toLowerCase() === key.toLowerCase()
    );
    const nextAlready = exists
      ? groceryState.alreadyHaveKeys.filter((k) => k.toLowerCase() !== key.toLowerCase())
      : [...groceryState.alreadyHaveKeys, key];
    const nextChecked = exists
      ? groceryState.checkedKeys
      : groceryState.checkedKeys.filter((k) => k.toLowerCase() !== key.toLowerCase());
    await onUpdateGroceryState({
      alreadyHaveKeys: nextAlready,
      checkedKeys: nextChecked,
    });
  }

  async function handleAddManualItem(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = manualName.trim();
    if (!trimmed) return;
    const category =
      manualCategory === "auto" ? inferShelfLifeFromName(trimmed).category : manualCategory;
    const nextItem: ManualGroceryItem = {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      name: trimmed,
      quantity: null,
      unit: null,
      category,
      checked: false,
      notes: null,
    };
    await onUpdateGroceryState({
      manualItems: [...groceryState.manualItems, nextItem],
    });
    setManualName("");
    setManualCategory("auto");
  }

  async function toggleManualChecked(id: string) {
    const next = groceryState.manualItems.map((m) =>
      m.id === id ? { ...m, checked: !m.checked } : m
    );
    await onUpdateGroceryState({ manualItems: next });
  }

  async function deleteManualItem(id: string) {
    const next = groceryState.manualItems.filter((m) => m.id !== id);
    await onUpdateGroceryState({ manualItems: next });
  }

  async function handleCopyGroceryList() {
    const storeHeader = preferences.preferredStores[0] || null;
    const text = formatGroceryListAsText(groceryList, CATEGORY_LABELS, storeHeader);
    try {
      await navigator.clipboard.writeText(text);
      onNotify("Grocery list copied to clipboard");
    } catch {
      onNotify("Couldn't copy automatically — select text to copy");
    }
  }

  function handleOpenPutAway() {
    const drafts = buildPutAwayDraftsFromCheckedGroceries({
      groceryList,
      products,
    });
    if (drafts.length === 0) return;
    setPutAwayDrafts(drafts);
    setPutAwayOpen(true);
  }

  async function handleSaveEntryToBook(recipe: Recipe) {
    if (savingToBookId) return;
    setSavingToBookId(recipe.id);
    try {
      await onSaveRecipeToBook(recipe);
    } finally {
      setSavingToBookId(null);
    }
  }

  const totalMealsPlanned = planItems.reduce((sum, item) => sum + item.servings, 0);
  const storeName = preferences.preferredStores[0] ?? null;

  return (
    <div className="space-y-4">
      {/* Cooking Profile Banner */}
      <div className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-stone-900">This Week&apos;s Plan &amp; Shop</h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
              <Store className="h-3.5 w-3.5 text-[#1B4332]" />
              <span>
                {preferences.preferredStores.length > 0
                  ? preferences.preferredStores.join(", ")
                  : "Set your preferred store"}
              </span>
              <span className="text-stone-300">·</span>
              <span>
                {preferences.cookSessionsPerWeek}x/wk ({preferences.mealsPerSession} meals each)
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenPreferences}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Preferences
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onOpenGenerate}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#1B4332] px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate Recipes
          </button>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#1B4332]" />
            Pick from Book
          </button>
        </div>
      </div>

      {/* Planned Recipes for This Week */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#1B4332]" />
            <h3 className="text-xs font-bold tracking-wider text-stone-600 uppercase">
              Planned Recipes ({planItems.length} · {totalMealsPlanned}{" "}
              {totalMealsPlanned === 1 ? "meal" : "meals"})
            </h3>
          </div>

          {planItems.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-[11px] font-semibold text-stone-500"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onClearWeek();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white"
                >
                  Confirm Clear
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-[11px] font-semibold text-stone-400 hover:text-rose-600"
              >
                Start new week
              </button>
            )
          )}
        </div>

        {planItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 p-6 text-center">
            <p className="text-sm font-semibold text-stone-700">No recipes planned for this week</p>
            <p className="mx-auto mt-1 max-w-xs text-xs text-stone-500">
              Generate 1 or 2 new recipes tailored to your routine, or pick favorites from your
              Recipe Book to auto-build your grocery list.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {planItems.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-2xl border bg-white p-3.5 shadow-xs transition ${
                  entry.cooked
                    ? "border-emerald-200/70 bg-emerald-50/30"
                    : "border-stone-200/80"
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => void onUpdatePlanItem(entry.id, { cooked: !entry.cooked })}
                    aria-label={entry.cooked ? "Mark uncooked" : "Mark cooked"}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      entry.cooked
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-stone-300 bg-white hover:border-[#1B4332]"
                    }`}
                  >
                    {entry.cooked && <Check className="h-3.5 w-3.5" />}
                  </button>

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectRecipe(entry.recipe)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectRecipe(entry.recipe);
                      }
                    }}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p
                        className={`text-sm font-bold ${
                          entry.cooked ? "text-stone-400 line-through" : "text-stone-900"
                        }`}
                      >
                        {entry.recipe.title}
                      </p>
                      {!entry.recipe.inBook && (
                        <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          This week only
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {entry.cooked ? "Cooked · ingredients removed from list" : "Tap to view steps"}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="flex items-center gap-1 rounded-xl bg-stone-100 p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdatePlanItem(entry.id, {
                            servings: Math.max(1, entry.servings - 1),
                          })
                        }
                        aria-label="Decrease servings"
                        className="rounded-lg p-1 text-stone-600 hover:bg-white"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[2.5rem] text-center text-[11px] font-bold text-stone-800">
                        {entry.servings} srv
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdatePlanItem(entry.id, {
                            servings: Math.min(16, entry.servings + 1),
                          })
                        }
                        aria-label="Increase servings"
                        className="rounded-lg p-1 text-stone-600 hover:bg-white"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void onRemovePlanItem(entry.id)}
                      aria-label="Remove from weekly plan"
                      className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {!entry.recipe.inBook && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
                    <span className="text-[11px] text-stone-500">
                      Not in your Recipe Book yet
                    </span>
                    <button
                      type="button"
                      disabled={savingToBookId === entry.recipe.id}
                      onClick={() => void handleSaveEntryToBook(entry.recipe)}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-[11px] font-semibold text-[#1B4332] transition hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      {savingToBookId === entry.recipe.id ? "Saving..." : "Save to Book"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Smart Grocery List ("What do I need to pick up?") */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-[#1B4332]" />
            <h3 className="text-xs font-bold tracking-wider text-stone-600 uppercase">
              Need to Pick Up{storeName ? ` · ${storeName}` : ""}
            </h3>
          </div>

          {groceryList.summary.needToBuyCount > 0 && (
            <button
              type="button"
              onClick={handleCopyGroceryList}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50"
            >
              <Copy className="h-3 w-3" />
              Copy List
            </button>
          )}
        </div>

        {/* Summary pills */}
        {(planItems.length > 0 || groceryList.manualItems.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#1B4332] px-3 py-1 text-[11px] font-semibold text-white">
              {groceryList.summary.needToBuyCount - groceryList.summary.checkedCount} left to buy
            </span>
            {groceryList.summary.checkedCount > 0 && (
              <button
                type="button"
                onClick={handleOpenPutAway}
                className="rounded-full bg-stone-200 px-3 py-1 text-[11px] font-semibold text-stone-700 transition hover:bg-stone-300/80"
              >
                {groceryList.summary.checkedCount} in cart
              </button>
            )}
            {groceryList.summary.inPantryCount > 0 && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                {groceryList.summary.inPantryCount} already in pantry
              </span>
            )}
          </div>
        )}

        {/* Complete Shopping -> Add Checked Items to Pantry / Fridge Banner */}
        {groceryList.summary.checkedCount > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/80 px-4 py-3 shadow-xs">
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-950">
                {groceryList.summary.checkedCount}{" "}
                {groceryList.summary.checkedCount === 1 ? "item" : "items"} checked off
              </p>
              <p className="text-[11px] text-emerald-800/85">
                Done shopping? Stock them straight into your fridge &amp; pantry.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenPutAway}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326] active:scale-[0.98]"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              Add to Pantry
            </button>
          </div>
        )}

        {/* Quick add manual item */}
        <form onSubmit={handleAddManualItem} className="flex gap-2">
          <input
            type="text"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            placeholder="Add extra item to pick up (e.g. bananas, coffee)..."
            className="flex-1 rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!manualName.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-2xl bg-[#1B4332] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        {/* Aisle-grouped Need to Buy list */}
        {groceryList.byAisle.length === 0 ? (
          planItems.length > 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
              <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600" />
              <p className="mt-2 text-sm font-bold text-emerald-900">
                You already have every ingredient!
              </p>
              <p className="mt-0.5 text-xs text-emerald-700">
                All ingredients for your planned meals match your current pantry.
              </p>
            </div>
          ) : null
        ) : (
          <div className="space-y-3">
            {groceryList.byAisle.map((group) => (
              <div
                key={group.category}
                className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs"
              >
                <div className="border-b border-stone-100 bg-stone-50/80 px-4 py-2">
                  <span className="text-[11px] font-bold tracking-wider text-stone-500 uppercase">
                    {CATEGORY_LABELS[group.category]}
                  </span>
                </div>

                <div className="divide-y divide-stone-100">
                  {group.items.map((item) => (
                    <div
                      key={item.key}
                      className={`flex items-start justify-between gap-2.5 px-4 py-3 transition ${
                        item.checked ? "bg-stone-50/60" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void toggleCheckedKey(item.key)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            item.checked
                              ? "border-[#1B4332] bg-[#1B4332] text-white"
                              : "border-stone-300 bg-white"
                          }`}
                        >
                          {item.checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <span
                              className={`text-sm font-semibold ${
                                item.checked ? "text-stone-400 line-through" : "text-stone-900"
                              }`}
                            >
                              {item.name}
                            </span>
                            {item.amountSummary && (
                              <span className="text-xs font-medium text-stone-500">
                                {item.amountSummary}
                              </span>
                            )}
                            {item.isStaple && (
                              <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
                                Staple
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-stone-400">
                            {Array.from(new Set(item.sources.map((s) => s.recipeTitle))).join(
                              " · "
                            )}
                          </p>
                          {item.expiredPantryMatches.length > 0 && (
                            <p className="mt-0.5 text-[11px] font-medium text-rose-600">
                              Expired in{" "}
                              {LOCATION_LABELS[item.expiredPantryMatches[0].location].toLowerCase()}{" "}
                              — buy fresh
                            </p>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => void toggleAlreadyHaveKey(item.key)}
                        title="Already have this at home"
                        className="shrink-0 rounded-lg border border-stone-200 px-2 py-1 text-[10px] font-semibold text-stone-500 hover:bg-emerald-50 hover:text-emerald-700"
                      >
                        Have it
                      </button>
                    </div>
                  ))}

                  {group.manualItems.map((manual) => (
                    <div
                      key={manual.id}
                      className={`flex items-center justify-between gap-2.5 px-4 py-3 ${
                        manual.checked ? "bg-stone-50/60" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void toggleManualChecked(manual.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            manual.checked
                              ? "border-[#1B4332] bg-[#1B4332] text-white"
                              : "border-stone-300 bg-white"
                          }`}
                        >
                          {manual.checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span
                            className={`text-sm font-semibold ${
                              manual.checked ? "text-stone-400 line-through" : "text-stone-900"
                            }`}
                          >
                            {manual.name}
                          </span>
                          <span className="ml-1.5 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
                            Extra
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteManualItem(manual.id)}
                        aria-label="Remove extra item"
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Already in Pantry Collapsible Section */}
        {groceryList.inPantry.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-emerald-200/70 bg-white">
            <button
              type="button"
              onClick={() => setShowInPantry((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span className="text-xs font-bold text-stone-800">
                  Already in Your Pantry ({groceryList.inPantry.length})
                </span>
              </div>
              {showInPantry ? (
                <ChevronUp className="h-4 w-4 text-stone-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-stone-400" />
              )}
            </button>

            {showInPantry && (
              <div className="divide-y divide-stone-100 border-t border-stone-100">
                {groceryList.inPantry.map((item) => {
                  const match = item.pantryMatches[0];
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2.5 px-4 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-stone-700">
                          {item.name}{" "}
                          <span className="font-normal text-stone-400">({item.amountSummary})</span>
                        </p>
                        {match ? (
                          <p className="text-[11px] text-emerald-700">
                            In {LOCATION_LABELS[match.location]} · {match.quantity} {match.unit}
                            {match.daysUntilExpiration !== null && match.daysUntilExpiration <= 5
                              ? ` · expires in ${match.daysUntilExpiration}d`
                              : ""}
                          </p>
                        ) : (
                          <p className="text-[11px] text-stone-400">Marked as already at home</p>
                        )}
                      </div>

                      {item.markedAlreadyHave && !match && (
                        <button
                          type="button"
                          onClick={() => void toggleAlreadyHaveKey(item.key)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 px-2 py-1 text-[10px] font-semibold text-stone-600 hover:bg-stone-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Need to buy
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Put Away Checked Groceries Sheet */}
      <PutAwayGroceriesSheet
        open={putAwayOpen}
        initialDrafts={putAwayDrafts}
        onClose={() => setPutAwayOpen(false)}
        onConfirm={onPutAwayGroceries}
      />

      {/* Pick from Recipe Book Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="flex max-h-[82dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF9F6] shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200/80 bg-white px-5 py-4">
              <h3 className="text-base font-bold text-stone-900">Pick from Recipe Book</h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-xl p-1.5 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-stone-100 bg-white px-5 py-2.5">
              <input
                type="text"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Filter saved recipes..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
              {filteredPickerRecipes.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-500">
                  No saved recipes yet. Generate or import a recipe first!
                </p>
              ) : (
                filteredPickerRecipes.map((recipe) => {
                  const alreadyInPlan = planItems.some((p) => p.recipeId === recipe.id);
                  return (
                    <div
                      key={recipe.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-stone-900">{recipe.title}</p>
                        <p className="text-[11px] text-stone-500">
                          {recipe.servings} servings · {recipe.ingredients.length} ingredients
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await onAddRecipeToPlan(recipe);
                          setPickerOpen(false);
                        }}
                        className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                          alreadyInPlan
                            ? "bg-[#E8F3EE] text-[#1B4332]"
                            : "bg-[#1B4332] text-white hover:bg-[#143326]"
                        }`}
                      >
                        {alreadyInPlan ? "+ Add Again" : "+ Add"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
