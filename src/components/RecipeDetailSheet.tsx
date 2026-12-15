"use client";

import { createPortal } from "react-dom";
import { useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  CalendarCheck,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  Minus,
  Pencil,
  Printer,
  Plus,
  ShoppingBag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  findPantryMatchesForIngredient,
  formatScaledIngredient,
  isCookingWater,
} from "@/lib/grocery-list";
import { LOCATION_LABELS, type InventoryItemWithProduct, type Recipe } from "@/lib/types";

interface RecipeDetailSheetProps {
  recipe: Recipe | null;
  inventory: InventoryItemWithProduct[];
  isPlanned: boolean;
  onUseAll: (item: InventoryItemWithProduct) => Promise<void>;
  onOpenItem: (item: InventoryItemWithProduct) => Promise<void>;
  onClose: () => void;
  onEdit: (recipe: Recipe) => void;
  onDelete: (id: string) => Promise<void>;
  onToggleFavorite: (recipe: Recipe) => Promise<void>;
  onAddToWeeklyPlan: (recipe: Recipe, servings: number) => Promise<void>;
  onSaveToBook?: (recipe: Recipe) => Promise<void>;
}

export function RecipeDetailSheet({
  recipe,
  inventory,
  isPlanned,
  onUseAll,
  onOpenItem,
  onClose,
  onEdit,
  onDelete,
  onToggleFavorite,
  onAddToWeeklyPlan,
  onSaveToBook,
}: RecipeDetailSheetProps) {
  const [cooking, setCooking] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState("");
  const [targetServings, setTargetServings] = useState(2);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (recipe) {
      setTargetServings(recipe.servings || 2);
      setCompletedSteps([]);
      setCooking(false);
      setSelectedIds({});
      setNotice("");
      setConfirmDelete(false);
    }
  }, [recipe]);

  const ingredientRows = useMemo(() => {
    if (!recipe) return [];
    return recipe.ingredients.map((ing, idx) => {
      const { active, expired } = findPantryMatchesForIngredient(ing.name || ing.rawText, inventory);
      return {
        idx,
        ing,
        displayText: formatScaledIngredient(ing, recipe.servings, targetServings),
        activeMatches: active,
        availableWater: isCookingWater(ing.name || ing.rawText),
        cookingMatches: active.filter(m => m.location !== "freezer").sort((a,b) => Number(b.location === "fridge") - Number(a.location === "fridge")),
        expiredMatches: expired,
      };
    });
  }, [recipe, inventory, targetServings]);

  if (!recipe) return null;

  const haveCount = ingredientRows.filter((r) => r.availableWater || r.activeMatches.length > 0).length;
  const missingCount = ingredientRows.length - haveCount;
  const totalMinutes = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);

  function toggleStep(index: number) {
    setCompletedSteps((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  }

  async function handlePlan() {
    if (!recipe) return;
    setBusy(true);
    try {
      await onAddToWeeklyPlan(recipe, targetServings);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!recipe) return;
    setBusy(true);
    try {
      await onDelete(recipe.id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden wrap-anywhere rounded-t-3xl bg-[#FAF9F6] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-200/80 bg-white px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-stone-900">{recipe.title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
              {totalMinutes > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-stone-400" />
                  {recipe.prepMinutes ? `${recipe.prepMinutes}m prep` : ""}
                  {recipe.prepMinutes && recipe.cookMinutes ? " · " : ""}
                  {recipe.cookMinutes ? `${recipe.cookMinutes}m cook` : ""}
                </span>
              )}
              {recipe.sourceUrl ? (
                <a
                  href={recipe.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#1B4332] hover:underline"
                >
                  {recipe.sourceName || "Source Link"}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : recipe.sourceName ? (
                <span>{recipe.sourceName}</span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => window.print()} aria-label="Print or save recipe as PDF"
              title="Print or save recipe as PDF" className="rounded-xl p-2 text-stone-500 hover:bg-stone-100">
              <Printer className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void onToggleFavorite(recipe)}
              aria-label="Toggle favorite"
              className={`rounded-xl p-2 transition ${
                recipe.isFavorite
                  ? "bg-rose-50 text-rose-500"
                  : "text-stone-400 hover:bg-stone-100"
              }`}
            >
              <Heart className={`h-4 w-4 ${recipe.isFavorite ? "fill-current" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => onEdit(recipe)}
              aria-label="Edit recipe"
              className="rounded-xl p-2 text-stone-500 hover:bg-stone-100"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {!recipe.inBook && onSaveToBook && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-950">This week only</p>
                <p className="text-[11px] text-emerald-800/85">
                  Enjoyed it? Save it to keep in your Recipe Book.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onSaveToBook(recipe);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326] disabled:opacity-50"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save to Book
              </button>
            </div>
          )}

          {recipe.description && (
            <p className="text-sm leading-relaxed text-stone-600">{recipe.description}</p>
          )}

          {recipe.categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {recipe.categories.map((cat) => (
                <span
                  key={cat}
                  className="rounded-full bg-[#E8F3EE] px-2.5 py-1 text-[11px] font-semibold text-[#1B4332]"
                >
                  {cat}
                </span>
              ))}
            </div>
          )}

          {/* Servings Scaler + Pantry Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-[#1B4332]" />
              <span className="text-xs font-semibold text-stone-700">Servings</span>
              <div className="flex items-center gap-1.5 rounded-xl bg-stone-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setTargetServings((s) => Math.max(1, s - 1))}
                  className="rounded-lg p-1 text-stone-600 hover:bg-white"
                  aria-label="Decrease servings"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[2rem] text-center text-xs font-bold text-stone-900">
                  {targetServings}
                </span>
                <button
                  type="button"
                  onClick={() => setTargetServings((s) => Math.min(16, s + 1))}
                  className="rounded-lg p-1 text-stone-600 hover:bg-white"
                  aria-label="Increase servings"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {haveCount} on hand
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700">
                <ShoppingBag className="h-3.5 w-3.5" />
                {missingCount} to buy
              </span>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
            <button type="button" className="font-semibold text-[#1B4332]" aria-expanded={cooking}
              onClick={() => setCooking(!cooking)}>{cooking ? "Finish cooking" : "Cook this recipe"}</button>
            {cooking && <>
              <p className="text-sm">Choose the item you used for each ingredient.</p>
              {ingredientRows.map(({idx, displayText, cookingMatches}) => {
                const selected = cookingMatches.find(m => m.inventoryItemId === selectedIds[idx]) ?? cookingMatches[0];
                const item = inventory.find(i => i.id === selected?.inventoryItemId);
                return <div key={idx} className="space-y-2 border-t border-stone-100 pt-2 text-sm">
                  <p>{displayText}</p>
                  {item ? <>
                    <select className="max-w-full" aria-label={`Inventory for ${displayText}`} value={item.id}
                      onChange={e => setSelectedIds({...selectedIds, [idx]: e.target.value})}>
                      {cookingMatches.map(m => <option key={m.inventoryItemId} value={m.inventoryItemId}>
                        {m.productName} · {LOCATION_LABELS[m.location]} · {m.quantity} {m.unit}
                        {m.daysUntilExpiration !== null ? ` · expires in ${m.daysUntilExpiration}d` : ""}
                      </option>)}
                    </select>
                    <div className="flex flex-wrap gap-3 text-xs font-semibold">
                      <button disabled={busy} onClick={async () => {
                        setBusy(true);
                        setNotice("");
                        try {
                          if (!item.isOpened) await onOpenItem(item);
                          setNotice(`Kept ${item.quantity} ${item.unit} of ${item.product.name}.`);
                        } catch { setNotice("Could not record partial use. Check inventory before retrying."); }
                        finally { setBusy(false); }
                      }}>Used some · keep quantity{!item.isOpened && item.location === "pantry" && item.product.refrigerateAfterOpening ? " and refrigerate" : ""}</button>
                      <button disabled={busy} className="text-rose-700" onClick={async () => {
                        if (!window.confirm(`Remove all ${item.quantity} ${item.unit} of ${item.product.name} from ${LOCATION_LABELS[item.location]}?`)) return;
                        setBusy(true);
                        setNotice("");
                        try { await onUseAll(item); }
                        finally { setBusy(false); }
                      }}>Used all · remove item</button>
                    </div>
                  </> : <p className="text-stone-500">No matching pantry or fridge item.</p>}
                </div>;
              })}
              <p role="status" className="text-sm">{notice}</p>
            </>}
          </div>

          {/* Ingredients */}
          <div>
            <h3 className="mb-2.5 text-xs font-bold tracking-wider text-stone-500 uppercase">
              Ingredients ({ingredientRows.length})
            </h3>
            <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200/80 bg-white">
              {ingredientRows.map(({ idx, ing, displayText, activeMatches, expiredMatches, availableWater }) => {
                const inPantry = availableWater || activeMatches.length > 0;
                const primaryMatch = activeMatches[0];
                return (
                  <div key={idx} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-stone-800">{displayText}</p>
                      {ing.optional && (
                        <span className="text-[10px] font-medium text-stone-400">Optional</span>
                      )}
                      {!inPantry && expiredMatches.length > 0 && (
                        <p className="mt-0.5 text-[11px] font-medium text-rose-600">
                          Only expired {expiredMatches[0].productName} in{" "}
                          {LOCATION_LABELS[expiredMatches[0].location].toLowerCase()}
                        </p>
                      )}
                    </div>

                    {inPantry && primaryMatch ? (
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        {LOCATION_LABELS[primaryMatch.location]}
                        {primaryMatch.daysUntilExpiration !== null &&
                        primaryMatch.daysUntilExpiration <= 5
                          ? ` · ${primaryMatch.daysUntilExpiration}d`
                          : " ✓"}
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-500">
                        {availableWater ? "Available" : "Need"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Instructions */}
          <div>
            <h3 className="mb-2.5 text-xs font-bold tracking-wider text-stone-500 uppercase">
              Instructions ({recipe.instructions.length} steps)
            </h3>
            {recipe.instructions.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-stone-200 bg-white p-4 text-xs text-stone-400">
                No instructions added yet.
              </p>
            ) : (
              <ol className="space-y-2">
                {recipe.instructions.map((step, index) => {
                  const done = completedSteps.includes(index);
                  return (
                    <li
                      key={index}
                      onClick={() => toggleStep(index)}
                      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition ${
                        done
                          ? "border-emerald-200/70 bg-emerald-50/40 text-stone-400 line-through"
                          : "border-stone-200/80 bg-white text-stone-800 hover:border-stone-300"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                          done
                            ? "bg-emerald-600 text-white"
                            : "bg-[#E8F3EE] text-[#1B4332]"
                        }`}
                      >
                        {done ? <Check className="h-3 w-3" /> : index + 1}
                      </span>
                      <span className="text-sm leading-relaxed">{step}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          {recipe.notes && (
            <div className="rounded-2xl border border-stone-200/80 bg-amber-50/50 p-3.5">
              <p className="text-[11px] font-bold tracking-wider text-amber-800 uppercase">Notes</p>
              <p className="mt-1 text-xs leading-relaxed text-stone-700">{recipe.notes}</p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="border-t border-stone-200/80 bg-white px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          {confirmDelete ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-700">Delete this recipe?</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteConfirm}
                  className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {busy ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2.5 text-xs font-semibold text-stone-500 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handlePlan}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#1B4332] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50"
              >
                {isPlanned ? (
                  <>
                    <CalendarCheck className="h-4 w-4" />
                    Add Again ({targetServings} serv)
                  </>
                ) : (
                  <>
                    <CalendarPlus className="h-4 w-4" />
                    {busy ? "Adding..." : `Add to This Week (${targetServings} servings)`}
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
      {createPortal(
        <article className="recipe-print">
          <h1>{recipe.title}</h1>
          {recipe.description && <p>{recipe.description}</p>}
          <p>{targetServings} servings{recipe.prepMinutes ? ` · Prep ${recipe.prepMinutes} min` : ""}
            {recipe.cookMinutes ? ` · Cook ${recipe.cookMinutes} min` : ""}</p>
          <h2>Ingredients</h2>
          <ul>{ingredientRows.map(({ idx, displayText }) => <li key={idx}>{displayText}</li>)}</ul>
          <h2>Instructions</h2>
          <ol>{recipe.instructions.map((step, idx) => <li key={idx}>{step}</li>)}</ol>
          {recipe.notes && <><h2>Notes</h2><p>{recipe.notes}</p></>}
          {(recipe.sourceName || recipe.sourceUrl) && <p>Source: {recipe.sourceUrl || recipe.sourceName}</p>}
        </article>, document.body
      )}
    </div>
  );
}
