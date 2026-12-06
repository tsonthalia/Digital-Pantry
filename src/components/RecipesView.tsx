"use client";

import { useMemo, useState } from "react";
import {
  CalendarCheck,
  CalendarPlus,
  ChefHat,
  Clock,
  Download,
  Heart,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { computeRecipePantryCoverage } from "@/lib/grocery-list";
import type {
  CookingPreferences,
  InventoryItemWithProduct,
  Recipe,
  WeeklyPlanItemWithRecipe,
} from "@/lib/types";

interface RecipesViewProps {
  recipes: Recipe[];
  inventory: InventoryItemWithProduct[];
  weeklyPlan: WeeklyPlanItemWithRecipe[];
  preferences: CookingPreferences;
  onSelectRecipe: (recipe: Recipe) => void;
  onOpenImport: (initialMode?: "url" | "text" | "manual") => void;
  onOpenGenerate: () => void;
  onToggleFavorite: (recipe: Recipe) => Promise<void>;
  onAddToWeeklyPlan: (recipe: Recipe) => Promise<void>;
}

const SOURCE_LABELS: Record<Recipe["sourceType"], string> = {
  ai_generated: "AI",
  url_import: "Web",
  text_import: "Pasted",
  manual: "Manual",
};

export function RecipesView({
  recipes,
  inventory,
  weeklyPlan,
  preferences,
  onSelectRecipe,
  onOpenImport,
  onOpenGenerate,
  onToggleFavorite,
  onAddToWeeklyPlan,
}: RecipesViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [addingId, setAddingId] = useState<string | null>(null);

  const plannedRecipeIds = useMemo(
    () => new Set(weeklyPlan.map((entry) => entry.recipeId)),
    [weeklyPlan]
  );

  const allCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of recipes) {
      for (const cat of r.categories) {
        counts.set(cat, (counts.get(cat) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([cat]) => cat);
  }, [recipes]);

  const favoriteCount = useMemo(() => recipes.filter((r) => r.isFavorite).length, [recipes]);

  const coverageMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeRecipePantryCoverage>>();
    for (const r of recipes) {
      map.set(r.id, computeRecipePantryCoverage(r, inventory));
    }
    return map;
  }, [recipes, inventory]);

  const visibleRecipes = useMemo(() => {
    let list = recipes;
    if (selectedCategory === "__favorites__") {
      list = list.filter((r) => r.isFavorite);
    } else if (selectedCategory !== "all") {
      const target = selectedCategory.toLowerCase();
      list = list.filter((r) => r.categories.some((c) => c.toLowerCase() === target));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      list = list.filter((r) => {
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
        return tokens.every((t) => haystack.includes(t));
      });
    }

    return list;
  }, [recipes, selectedCategory, searchQuery]);

  async function handleQuickPlan(e: React.MouseEvent, recipe: Recipe) {
    e.stopPropagation();
    if (addingId) return;
    setAddingId(recipe.id);
    try {
      await onAddToWeeklyPlan(recipe);
    } finally {
      setAddingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Hero / Action Card */}
      <div className="rounded-3xl border border-stone-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-stone-900">Recipe Book</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              {recipes.length} {recipes.length === 1 ? "saved recipe" : "saved recipes"}
              {preferences.preferredStores.length > 0
                ? ` · ${preferences.preferredStores[0]}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGenerate}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326] active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOpenImport("url")}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            <Download className="h-3.5 w-3.5 text-[#1B4332]" />
            Import Link / Text
          </button>
          <button
            type="button"
            onClick={() => onOpenImport("manual")}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            <Plus className="h-3.5 w-3.5 text-[#1B4332]" />
            New Recipe
          </button>
        </div>
      </div>

      {/* Search & Category Filters */}
      {recipes.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recipes, ingredients, or categories..."
              className="w-full rounded-2xl border border-stone-200 bg-white py-2.5 pr-9 pl-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                selectedCategory === "all"
                  ? "bg-[#1B4332] text-white"
                  : "border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
              }`}
            >
              All ({recipes.length})
            </button>

            {favoriteCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategory("__favorites__")}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === "__favorites__"
                    ? "bg-rose-600 text-white"
                    : "border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                }`}
              >
                <Heart className="h-3 w-3 fill-current" />
                Favorites ({favoriteCount})
              </button>
            )}

            {allCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? "bg-[#1B4332] text-white"
                    : "border border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recipe List or Empty State */}
      {recipes.length === 0 ? (
        <div className="rounded-3xl border border-stone-200/80 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F3EE] text-[#1B4332]">
            <ChefHat className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-bold text-stone-900">Your Recipe Book is empty</h3>
          <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-stone-500">
            Generate personalized weekly recipes tailored to your store &amp; pantry, or import your
            favorites from a web link or pasted text.
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={onOpenGenerate}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#1B4332] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#143326]"
            >
              <Sparkles className="h-4 w-4" />
              Generate Weekly Recipes
            </button>
            <button
              type="button"
              onClick={() => onOpenImport("url")}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <Download className="h-4 w-4" />
              Import from Link / Text
            </button>
          </div>
        </div>
      ) : visibleRecipes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 p-8 text-center">
          <p className="text-sm font-semibold text-stone-700">No matching recipes found</p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("all");
              setSearchQuery("");
            }}
            className="mt-3 rounded-xl bg-stone-100 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleRecipes.map((recipe) => {
            const coverage = coverageMap.get(recipe.id);
            const totalMinutes = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
            const isPlanned = plannedRecipeIds.has(recipe.id);
            const hasMostIngredients =
              coverage && coverage.totalCount > 0 && coverage.haveCount / coverage.totalCount >= 0.6;

            return (
              <div
                key={recipe.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectRecipe(recipe)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectRecipe(recipe);
                  }
                }}
                className="cursor-pointer rounded-2xl border border-stone-200/80 bg-white p-4 shadow-xs transition hover:border-stone-300 active:scale-[0.995]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-sm font-bold text-stone-900">{recipe.title}</h3>
                      <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-500">
                        {SOURCE_LABELS[recipe.sourceType]}
                      </span>
                    </div>
                    {recipe.description && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-500">
                        {recipe.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onToggleFavorite(recipe);
                    }}
                    aria-label={recipe.isFavorite ? "Remove from favorites" : "Add to favorites"}
                    className={`shrink-0 rounded-xl p-2 transition ${
                      recipe.isFavorite
                        ? "bg-rose-50 text-rose-500"
                        : "text-stone-300 hover:bg-stone-100 hover:text-stone-500"
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${recipe.isFavorite ? "fill-current" : ""}`} />
                  </button>
                </div>

                {/* Meta row */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                  {totalMinutes > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-stone-400" />
                      {totalMinutes} min
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-stone-400" />
                    {recipe.servings} {recipe.servings === 1 ? "serving" : "servings"}
                  </span>
                  {coverage && coverage.totalCount > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        hasMostIngredients
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {coverage.haveCount}/{coverage.totalCount} in pantry
                      {coverage.expiringMatchCount > 0 ? " · uses expiring" : ""}
                    </span>
                  )}
                </div>

                {/* Categories + Plan CTA */}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {recipe.categories.slice(0, 4).map((cat) => (
                      <span
                        key={cat}
                        className="rounded-lg bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600"
                      >
                        {cat}
                      </span>
                    ))}
                    {recipe.categories.length > 4 && (
                      <span className="text-[10px] font-medium text-stone-400">
                        +{recipe.categories.length - 4}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={addingId === recipe.id}
                    onClick={(e) => handleQuickPlan(e, recipe)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      isPlanned
                        ? "bg-[#E8F3EE] text-[#1B4332] hover:bg-[#d8ebdf]"
                        : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                    }`}
                  >
                    {isPlanned ? (
                      <>
                        <CalendarCheck className="h-3.5 w-3.5" />
                        In Plan
                      </>
                    ) : (
                      <>
                        <CalendarPlus className="h-3.5 w-3.5" />
                        {addingId === recipe.id ? "Adding..." : "+ This Week"}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
