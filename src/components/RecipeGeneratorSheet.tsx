"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  CalendarCheck,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  RefreshCw,
  Settings2,
  Sparkles,
  Store,
  Users,
  X,
} from "lucide-react";
import { findPantryMatchesForIngredient } from "@/lib/grocery-list";
import type {
  CookingPreferences,
  GeneratedRecipeDraft,
  InventoryItemWithProduct,
  Recipe,
} from "@/lib/types";

interface RecipeGeneratorSheetProps {
  open: boolean;
  preferences: CookingPreferences;
  inventory: InventoryItemWithProduct[];
  geminiConfigured: boolean;
  onClose: () => void;
  onOpenPreferences: () => void;
  onAddDraftToPlan: (draft: GeneratedRecipeDraft, existingRecipeId?: string) => Promise<Recipe>;
  onSaveDraftToBook: (draft: GeneratedRecipeDraft, existingRecipeId?: string) => Promise<Recipe>;
  onFinishAndViewGroceryList: () => void;
}

interface DraftActionState {
  recipeId: string;
  inBook: boolean;
  planned: boolean;
}

const QUICK_PROMPTS = [
  "Easy Trader Joe's weeknight meals",
  "High protein & meal-prep friendly",
  "Under 30 minutes, minimal cleanup",
  "Cozy & comforting",
];

const MAX_SEEN_TITLES = 60;

export function RecipeGeneratorSheet({
  open,
  preferences,
  inventory,
  geminiConfigured,
  onClose,
  onOpenPreferences,
  onAddDraftToPlan,
  onSaveDraftToBook,
  onFinishAndViewGroceryList,
}: RecipeGeneratorSheetProps) {
  const [count, setCount] = useState(preferences.defaultRecipesPerWeek || 2);
  const [servings, setServings] = useState(preferences.defaultServingsPerRecipe || 2);
  const [prompt, setPrompt] = useState("");
  const [usePantry, setUsePantry] = useState(preferences.prioritizePantry);
  const [prioritizeExpiring, setPrioritizeExpiring] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [swappingIndex, setSwappingIndex] = useState<number | null>(null);
  const [committingAll, setCommittingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<GeneratedRecipeDraft[]>([]);
  const [resultMode, setResultMode] = useState<"gemini" | "demo" | null>(null);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [savedMap, setSavedMap] = useState<Record<number, DraftActionState>>({});
  const [busyMap, setBusyMap] = useState<Record<number, "plan" | "book" | undefined>>({});

  // Remember every recipe title shown across swaps and regenerations in this session
  // so clicking Swap or Regenerate always explores genuinely new dishes.
  const seenTitlesRef = useRef<string[]>([]);

  function rememberTitles(titles: string[]) {
    const next = [...seenTitlesRef.current];
    for (const raw of titles) {
      const t = raw.trim();
      if (!t) continue;
      if (!next.some((existing) => existing.toLowerCase() === t.toLowerCase())) {
        next.unshift(t);
      }
    }
    seenTitlesRef.current = next.slice(0, MAX_SEEN_TITLES);
  }

  function buildExcludeTitles(): string[] {
    const combined = [...drafts.map((d) => d.title), ...seenTitlesRef.current];
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const raw of combined) {
      const t = raw.trim();
      if (!t) continue;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(t);
      if (deduped.length >= MAX_SEEN_TITLES) break;
    }
    return deduped;
  }

  useEffect(() => {
    if (!open) return;
    setCount(preferences.defaultRecipesPerWeek || 2);
    setServings(preferences.defaultServingsPerRecipe || 2);
    setUsePantry(preferences.prioritizePantry);
    setError(null);
  }, [open, preferences]);

  if (!open) return null;

  const expiringCount = inventory.filter(
    (i) => i.freshnessStatus === "urgent" || i.freshnessStatus === "soon"
  ).length;

  async function handleGenerate() {
    if (generating) return;
    setGenerating(true);
    setError(null);
    setSavedMap({});
    setBusyMap({});
    try {
      const excludeTitles = buildExcludeTitles();
      const res = await fetch("/api/recipes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          count,
          servings,
          prompt: prompt.trim() || undefined,
          usePantry,
          prioritizeExpiring: usePantry && prioritizeExpiring,
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        recipes?: GeneratedRecipeDraft[];
        mode?: "gemini" | "demo";
        error?: string;
      };
      if (!res.ok || !data.recipes) {
        throw new Error(data.error || "Failed to generate recipes");
      }
      rememberTitles(data.recipes.map((r) => r.title));
      setDrafts(data.recipes);
      setResultMode(data.mode ?? "gemini");
      setExpandedIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate recipes");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSwapOne(index: number) {
    if (swappingIndex !== null || generating) return;
    setSwappingIndex(index);
    setError(null);
    try {
      const excludeTitles = buildExcludeTitles();
      const res = await fetch("/api/recipes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          count: 1,
          servings,
          prompt: prompt.trim() || undefined,
          usePantry,
          prioritizeExpiring: usePantry && prioritizeExpiring,
          excludeTitles,
        }),
      });
      const data = (await res.json()) as {
        recipes?: GeneratedRecipeDraft[];
        error?: string;
      };
      if (!res.ok || !data.recipes?.[0]) {
        throw new Error(data.error || "Failed to swap recipe");
      }
      const replacement = data.recipes[0];
      rememberTitles([replacement.title]);
      setDrafts((prev) => prev.map((d, idx) => (idx === index ? replacement : d)));
      setSavedMap((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to swap recipe");
    } finally {
      setSwappingIndex(null);
    }
  }

  async function handleAddToPlanOne(index: number) {
    const draft = drafts[index];
    const current = savedMap[index];
    if (!draft || current?.planned || busyMap[index] || committingAll) return;

    setBusyMap((prev) => ({ ...prev, [index]: "plan" }));
    setError(null);
    try {
      const saved = await onAddDraftToPlan(draft, current?.recipeId);
      setSavedMap((prev) => ({
        ...prev,
        [index]: {
          recipeId: saved.id,
          inBook: saved.inBook || prev[index]?.inBook || false,
          planned: true,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add recipe to weekly plan");
    } finally {
      setBusyMap((prev) => ({ ...prev, [index]: undefined }));
    }
  }

  async function handleSaveToBookOne(index: number) {
    const draft = drafts[index];
    const current = savedMap[index];
    if (!draft || current?.inBook || busyMap[index] || committingAll) return;

    setBusyMap((prev) => ({ ...prev, [index]: "book" }));
    setError(null);
    try {
      const saved = await onSaveDraftToBook(draft, current?.recipeId);
      setSavedMap((prev) => ({
        ...prev,
        [index]: {
          recipeId: saved.id,
          inBook: true,
          planned: prev[index]?.planned || false,
        },
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save recipe to Recipe Book");
    } finally {
      setBusyMap((prev) => ({ ...prev, [index]: undefined }));
    }
  }

  async function handleAddAllToPlanAndShop() {
    if (drafts.length === 0 || committingAll) return;
    setCommittingAll(true);
    setError(null);
    try {
      for (let i = 0; i < drafts.length; i++) {
        const existing = savedMap[i];
        if (existing?.planned) continue;
        const saved = await onAddDraftToPlan(drafts[i], existing?.recipeId);
        setSavedMap((prev) => ({
          ...prev,
          [i]: {
            recipeId: saved.id,
            inBook: saved.inBook || prev[i]?.inBook || false,
            planned: true,
          },
        }));
      }
      onClose();
      onFinishAndViewGroceryList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add recipes to plan");
    } finally {
      setCommittingAll(false);
    }
  }

  const allAlreadyPlanned = drafts.length > 0 && drafts.every((_, idx) => savedMap[idx]?.planned);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF9F6] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200/80 bg-white px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F3EE] text-[#1B4332]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">Generate Recipes</h2>
              <p className="text-[11px] text-stone-500">
                Personalized to your store, routine &amp; pantry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Active Profile Summary */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-stone-200/80 bg-white px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-stone-800">
                <Store className="h-3.5 w-3.5 text-[#1B4332]" />
                <span>
                  {preferences.preferredStores.length > 0
                    ? preferences.preferredStores.join(", ")
                    : "Any grocery store"}
                </span>
                <span className="text-stone-300">·</span>
                <span>
                  {preferences.cookSessionsPerWeek}x/wk · {preferences.mealsPerSession} meals each
                </span>
              </div>
              {(preferences.dietaryPreferences.length > 0 ||
                preferences.dislikedIngredients.length > 0) && (
                <p className="mt-0.5 truncate text-[11px] text-stone-500">
                  {[
                    ...preferences.dietaryPreferences,
                    ...preferences.dislikedIngredients.map((d) => `No ${d}`),
                  ].join(" · ")}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onOpenPreferences}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Profile
            </button>
          </div>

          {!geminiConfigured && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800">
              <strong>Demo mode:</strong> Add <code className="font-mono">GEMINI_API_KEY</code> in{" "}
              <code className="font-mono">.env.local</code> for live AI-generated recipes. Sample
              recipes still work end-to-end below!
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Controls */}
          <div className="space-y-3.5 rounded-2xl border border-stone-200/80 bg-white p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-600">
                  Recipes this week
                </label>
                <div className="mt-1.5 grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCount(n)}
                      className={`rounded-xl py-2 text-xs font-bold transition ${
                        count === n
                          ? "bg-[#1B4332] text-white"
                          : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-600">
                  Meals / servings each
                </label>
                <div className="mt-1.5 grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setServings(n)}
                      className={`rounded-xl py-2 text-xs font-bold transition ${
                        servings === n
                          ? "bg-[#1B4332] text-white"
                          : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setUsePantry((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  usePantry
                    ? "bg-[#E8F3EE] text-[#1B4332]"
                    : "border border-stone-200 bg-stone-50 text-stone-500"
                }`}
              >
                <Check className={`h-3.5 w-3.5 ${usePantry ? "opacity-100" : "opacity-30"}`} />
                Use my pantry ({inventory.length} items)
              </button>

              {usePantry && (
                <button
                  type="button"
                  onClick={() => setPrioritizeExpiring((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    prioritizeExpiring
                      ? "bg-amber-100 text-amber-800"
                      : "border border-stone-200 bg-stone-50 text-stone-500"
                  }`}
                >
                  <Check
                    className={`h-3.5 w-3.5 ${prioritizeExpiring ? "opacity-100" : "opacity-30"}`}
                  />
                  Prioritize expiring{expiringCount > 0 ? ` (${expiringCount})` : ""}
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-600">
                Any cravings or notes for this week? (optional)
              </label>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. One chicken bowl and one cozy pasta, all from Trader Joe's"
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:bg-white focus:outline-none"
              />
              <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setPrompt(chip)}
                    className="shrink-0 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-[10px] font-medium text-stone-600 hover:bg-stone-100"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326] disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating {count} fresh {count === 1 ? "recipe" : "recipes"}...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {drafts.length > 0
                    ? `Generate ${count} New ${count === 1 ? "Recipe" : "Recipes"}`
                    : `Generate ${count} ${count === 1 ? "Recipe" : "Recipes"} (${count * servings} meals)`}
                </>
              )}
            </button>
          </div>

          {/* Generated Draft Results */}
          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold tracking-wider text-stone-500 uppercase">
                  Suggested for This Week ({drafts.length})
                </h3>
                {resultMode === "demo" && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    Demo Preview
                  </span>
                )}
              </div>

              {drafts.map((draft, idx) => {
                const expanded = expandedIndex === idx;
                const savedInfo = savedMap[idx];
                const busyKind = busyMap[idx];
                const isSwapping = swappingIndex === idx;
                const totalMinutes = (draft.prepMinutes ?? 0) + (draft.cookMinutes ?? 0);

                let haveCount = 0;
                for (const ing of draft.ingredients) {
                  if (findPantryMatchesForIngredient(ing.name, inventory).active.length > 0) {
                    haveCount++;
                  }
                }
                const missingCount = Math.max(0, draft.ingredients.length - haveCount);

                return (
                  <div
                    key={`${draft.title}-${idx}`}
                    className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xs"
                  >
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-stone-900">{draft.title}</h4>
                          {draft.whyThisFits && (
                            <p className="mt-1 text-xs leading-relaxed text-[#1B4332]">
                              {draft.whyThisFits}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isSwapping || generating}
                          onClick={() => handleSwapOne(idx)}
                          title="Swap this recipe for a different idea"
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3 w-3 ${isSwapping ? "animate-spin" : ""}`} />
                          Swap
                        </button>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                        {totalMinutes > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-stone-400" />
                            {totalMinutes} min
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-stone-400" />
                          {draft.servings || servings} servings
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          {haveCount} in pantry
                        </span>
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          {missingCount} to pick up
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedIndex(expanded ? null : idx)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-stone-900"
                        >
                          {expanded ? (
                            <>
                              Hide details <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              Ingredients &amp; steps <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(savedInfo?.inBook) || Boolean(busyKind) || committingAll}
                            onClick={() => handleSaveToBookOne(idx)}
                            title="Save permanently to your Recipe Book"
                            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed ${
                              savedInfo?.inBook
                                ? "bg-emerald-50 text-emerald-700"
                                : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-60"
                            }`}
                          >
                            {busyKind === "book" ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Saving...
                              </>
                            ) : savedInfo?.inBook ? (
                              <>
                                <BookmarkCheck className="h-3.5 w-3.5" />
                                In Book
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3.5 w-3.5" />
                                Save to Book
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(savedInfo?.planned) || Boolean(busyKind) || committingAll}
                            onClick={() => handleAddToPlanOne(idx)}
                            title="Add to this week's meals without saving to your Recipe Book"
                            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed ${
                              savedInfo?.planned
                                ? "bg-emerald-600 text-white"
                                : "bg-[#E8F3EE] text-[#1B4332] hover:bg-[#d7ebdf] disabled:opacity-60"
                            }`}
                          >
                            {busyKind === "plan" ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Adding...
                              </>
                            ) : savedInfo?.planned ? (
                              <>
                                <CalendarCheck className="h-3.5 w-3.5" />
                                In Plan
                              </>
                            ) : (
                              <>
                                <CalendarPlus className="h-3.5 w-3.5" />
                                + This Week
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    {expanded && (
                      <div className="border-t border-stone-100 bg-stone-50/70 px-4 py-3 text-xs">
                        <p className="font-bold text-stone-700">Ingredients</p>
                        <ul className="mt-1.5 space-y-1">
                          {draft.ingredients.map((ing, iIdx) => {
                            const hasIt =
                              findPantryMatchesForIngredient(ing.name, inventory).active.length > 0;
                            return (
                              <li key={iIdx} className="flex items-center justify-between gap-2">
                                <span className="text-stone-700">{ing.rawText || ing.name}</span>
                                <span
                                  className={`shrink-0 text-[10px] font-semibold ${
                                    hasIt ? "text-emerald-700" : "text-amber-700"
                                  }`}
                                >
                                  {hasIt ? "Have" : "Buy"}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                        {draft.instructions.length > 0 && (
                          <>
                            <p className="mt-3 font-bold text-stone-700">Steps</p>
                            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-stone-600">
                              {draft.instructions.map((s, sIdx) => (
                                <li key={sIdx}>{s}</li>
                              ))}
                            </ol>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom CTA when recipes have been generated */}
        {drafts.length > 0 && (
          <div className="border-t border-stone-200/80 bg-white px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              disabled={committingAll}
              onClick={handleAddAllToPlanAndShop}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50"
            >
              {committingAll ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Building your grocery list...
                </>
              ) : allAlreadyPlanned ? (
                <>
                  View Weekly Plan &amp; Grocery List
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  Add All to This Week &amp; See Grocery List
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
            <p className="mt-1.5 text-center text-[10px] text-stone-400">
              Adds to your weekly meals only — save keepers to your Recipe Book anytime.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
