"use client";

import { useEffect, useState } from "react";
import { Loader2, Minus, Plus, Store, X } from "lucide-react";
import {
  POPULAR_STORES,
  type CookingPreferences,
  type UpdateCookingPreferencesInput,
} from "@/lib/types";

interface CookingPreferencesSheetProps {
  open: boolean;
  preferences: CookingPreferences;
  onClose: () => void;
  onSave: (updates: UpdateCookingPreferencesInput) => Promise<void>;
}

const DIETARY_CHIPS = [
  "High Protein",
  "Vegetarian",
  "Vegan",
  "Pescatarian",
  "Gluten-Free",
  "Dairy-Free",
  "Low Carb",
  "Budget-Friendly",
  "Quick Cleanup",
];

const CUISINE_CHIPS = [
  "Mediterranean",
  "Asian",
  "Mexican",
  "Italian",
  "Thai",
  "Indian",
  "American",
  "Middle Eastern",
];

export function CookingPreferencesSheet({
  open,
  preferences,
  onClose,
  onSave,
}: CookingPreferencesSheetProps) {
  const [preferredStores, setPreferredStores] = useState<string[]>([]);
  const [customStore, setCustomStore] = useState("");
  const [cookSessionsPerWeek, setCookSessionsPerWeek] = useState(2);
  const [mealsPerSession, setMealsPerSession] = useState(2);
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([]);
  const [cuisinePreferences, setCuisinePreferences] = useState<string[]>([]);
  const [dislikedIngredients, setDislikedIngredients] = useState<string[]>([]);
  const [dislikeInput, setDislikeInput] = useState("");
  const [maxCookMinutes, setMaxCookMinutes] = useState<number | null>(45);
  const [prioritizePantry, setPrioritizePantry] = useState(true);
  const [customNotes, setCustomNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPreferredStores(preferences.preferredStores);
    setCookSessionsPerWeek(preferences.cookSessionsPerWeek || 2);
    setMealsPerSession(preferences.mealsPerSession || 2);
    setDietaryPreferences(preferences.dietaryPreferences);
    setCuisinePreferences(preferences.cuisinePreferences);
    setDislikedIngredients(preferences.dislikedIngredients);
    setMaxCookMinutes(preferences.maxCookMinutes);
    setPrioritizePantry(preferences.prioritizePantry);
    setCustomNotes(preferences.customNotes ?? "");
    setCustomStore("");
    setDislikeInput("");
  }, [open, preferences]);

  if (!open) return null;

  function toggleInList(list: string[], value: string, setter: (next: string[]) => void) {
    const exists = list.some((item) => item.toLowerCase() === value.toLowerCase());
    if (exists) {
      setter(list.filter((item) => item.toLowerCase() !== value.toLowerCase()));
    } else {
      setter([...list, value]);
    }
  }

  function addCustomStore() {
    const trimmed = customStore.trim();
    if (!trimmed) return;
    if (!preferredStores.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      setPreferredStores((prev) => [...prev, trimmed]);
    }
    setCustomStore("");
  }

  function addDislike() {
    const parts = dislikeInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setDislikedIngredients((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) {
          next.push(p);
        }
      }
      return next;
    });
    setDislikeInput("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        preferredStores,
        cookSessionsPerWeek,
        mealsPerSession,
        defaultRecipesPerWeek: cookSessionsPerWeek,
        defaultServingsPerRecipe: mealsPerSession,
        dietaryPreferences,
        cuisinePreferences,
        dislikedIngredients,
        maxCookMinutes,
        prioritizePantry,
        customNotes: customNotes.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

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
          <div>
            <h2 className="text-base font-bold text-stone-900">Cooking Profile &amp; Preferences</h2>
            <p className="text-[11px] text-stone-500">
              Used automatically when generating weekly recipes
            </p>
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

        {/* Form Body */}
        <form
          id="cooking-preferences-form"
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {/* Preferred Grocery Stores */}
          <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
            <div className="flex items-center gap-1.5">
              <Store className="h-4 w-4 text-[#1B4332]" />
              <label className="text-xs font-bold text-stone-800">Where do you shop?</label>
            </div>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Recipes will favor ingredients easy to find at your preferred store(s).
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {POPULAR_STORES.map((store) => {
                const active = preferredStores.some((s) => s.toLowerCase() === store.toLowerCase());
                return (
                  <button
                    key={store}
                    type="button"
                    onClick={() => toggleInList(preferredStores, store, setPreferredStores)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#1B4332] text-white"
                        : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                    }`}
                  >
                    {store}
                  </button>
                );
              })}
              {preferredStores
                .filter((s) => !POPULAR_STORES.some((p) => p.toLowerCase() === s.toLowerCase()))
                .map((store) => (
                  <button
                    key={store}
                    type="button"
                    onClick={() => toggleInList(preferredStores, store, setPreferredStores)}
                    className="rounded-full bg-[#1B4332] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {store} ×
                  </button>
                ))}
            </div>
            <div className="mt-2.5 flex gap-2">
              <input
                type="text"
                value={customStore}
                onChange={(e) => setCustomStore(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomStore();
                  }
                }}
                placeholder="Add another store (e.g. H-E-B, Wegmans)..."
                className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomStore}
                className="rounded-xl bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-200"
              >
                Add
              </button>
            </div>
          </div>

          {/* Weekly Cooking Routine */}
          <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
            <label className="text-xs font-bold text-stone-800">Weekly Cooking Routine</label>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Sets your default generator count — you can always override it each week.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-stone-100 bg-stone-50 p-3">
                <span className="block text-[11px] font-semibold text-stone-600">
                  Recipes / week
                </span>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setCookSessionsPerWeek((n) => Math.max(1, n - 1))}
                    className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-700 hover:bg-stone-100"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-base font-bold text-stone-900">{cookSessionsPerWeek}</span>
                  <button
                    type="button"
                    onClick={() => setCookSessionsPerWeek((n) => Math.min(7, n + 1))}
                    className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-700 hover:bg-stone-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-stone-100 bg-stone-50 p-3">
                <span className="block text-[11px] font-semibold text-stone-600">
                  Meals per recipe
                </span>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setMealsPerSession((n) => Math.max(1, n - 1))}
                    className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-700 hover:bg-stone-100"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-base font-bold text-stone-900">{mealsPerSession}</span>
                  <button
                    type="button"
                    onClick={() => setMealsPerSession((n) => Math.min(8, n + 1))}
                    className="rounded-lg border border-stone-200 bg-white p-1.5 text-stone-700 hover:bg-stone-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
            <p className="mt-2 text-[11px] font-medium text-[#1B4332]">
              Default: {cookSessionsPerWeek} {cookSessionsPerWeek === 1 ? "recipe" : "recipes"} ×{" "}
              {mealsPerSession} {mealsPerSession === 1 ? "meal" : "meals"} ={" "}
              {cookSessionsPerWeek * mealsPerSession} meals/week
            </p>
          </div>

          {/* Dietary & Style */}
          <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
            <label className="text-xs font-bold text-stone-800">Dietary &amp; Cooking Style</label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DIETARY_CHIPS.map((chip) => {
                const active = dietaryPreferences.some(
                  (d) => d.toLowerCase() === chip.toLowerCase()
                );
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleInList(dietaryPreferences, chip, setDietaryPreferences)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "bg-[#1B4332] text-white"
                        : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <label className="mt-4 block text-xs font-bold text-stone-800">Favorite Cuisines</label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CUISINE_CHIPS.map((chip) => {
                const active = cuisinePreferences.some(
                  (c) => c.toLowerCase() === chip.toLowerCase()
                );
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleInList(cuisinePreferences, chip, setCuisinePreferences)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "bg-[#1B4332] text-white"
                        : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <label className="mt-4 block text-xs font-bold text-stone-800">
              Max Cook Time Preference
            </label>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[
                { label: "30 min", value: 30 },
                { label: "45 min", value: 45 },
                { label: "60 min", value: 60 },
                { label: "Any", value: null },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setMaxCookMinutes(opt.value)}
                  className={`rounded-xl py-2 text-xs font-semibold transition ${
                    maxCookMinutes === opt.value
                      ? "bg-[#1B4332] text-white"
                      : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Disliked Ingredients */}
          <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
            <label className="text-xs font-bold text-stone-800">
              Ingredients to Avoid / Allergies
            </label>
            {dislikedIngredients.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {dislikedIngredients.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      setDislikedIngredients((prev) => prev.filter((x) => x !== item))
                    }
                    className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    {item} ×
                  </button>
                ))}
              </div>
            )}
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={dislikeInput}
                onChange={(e) => setDislikeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addDislike();
                  }
                }}
                placeholder="e.g. cilantro, mushrooms, peanuts"
                className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={addDislike}
                className="rounded-xl bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-200"
              >
                Add
              </button>
            </div>
          </div>

          {/* Pantry Default & Custom Notes */}
          <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <span className="block text-xs font-bold text-stone-800">
                  Prioritize what&apos;s in my pantry
                </span>
                <span className="text-[11px] text-stone-500">
                  Default to building recipes around existing &amp; expiring items
                </span>
              </div>
              <input
                type="checkbox"
                checked={prioritizePantry}
                onChange={(e) => setPrioritizePantry(e.target.checked)}
                className="h-4 w-4 accent-[#1B4332]"
              />
            </label>

            <div>
              <label className="block text-xs font-bold text-stone-800">
                Extra Personal Notes for the AI Chef
              </label>
              <textarea
                rows={3}
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="e.g. I have an air fryer and Instant Pot. Love Trader Joe's frozen staples and meals that reheat well for lunch."
                className="mt-1.5 w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="border-t border-stone-200/80 bg-white px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <button
            type="submit"
            form="cooking-preferences-form"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving Profile...
              </>
            ) : (
              "Save Cooking Profile"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
