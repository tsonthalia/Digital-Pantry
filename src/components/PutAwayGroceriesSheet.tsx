"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, PackagePlus, X } from "lucide-react";
import type { PutAwayGroceryDraft } from "@/lib/grocery-list";
import { LOCATION_LABELS, type StorageLocation } from "@/lib/types";

interface PutAwayGroceriesSheetProps {
  open: boolean;
  initialDrafts: PutAwayGroceryDraft[];
  onClose: () => void;
  onConfirm: (selectedDrafts: PutAwayGroceryDraft[]) => Promise<void>;
}

const LOCATIONS: StorageLocation[] = ["fridge", "pantry", "freezer"];

export function PutAwayGroceriesSheet({
  open,
  initialDrafts,
  onClose,
  onConfirm,
}: PutAwayGroceriesSheetProps) {
  const [drafts, setDrafts] = useState<PutAwayGroceryDraft[]>(initialDrafts);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDrafts(initialDrafts);
      setError(null);
      setSubmitting(false);
    }
  }, [open, initialDrafts]);

  if (!open) return null;

  const selectedDrafts = drafts.filter((d) => d.selected && d.name.trim().length > 0);

  function updateDraft(draftId: string, patch: Partial<PutAwayGroceryDraft>) {
    setDrafts((prev) => prev.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)));
  }

  async function handleSubmit() {
    if (selectedDrafts.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(selectedDrafts);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add groceries to pantry");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF9F6] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200/80 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E8F3EE] text-[#1B4332]">
              <PackagePlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">Put Away Groceries</h2>
              <p className="text-[11px] text-stone-500">
                Confirm where each checked item goes — expiration dates are inferred automatically
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Draft List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {drafts.length === 0 ? (
            <p className="py-8 text-center text-xs text-stone-500">
              No checked shopping items to add right now.
            </p>
          ) : (
            drafts.map((draft) => (
              <div
                key={draft.draftId}
                className={`rounded-2xl border bg-white p-3.5 shadow-xs transition ${
                  draft.selected ? "border-stone-200/90" : "border-stone-200/50 opacity-55"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => updateDraft(draft.draftId, { selected: !draft.selected })}
                    aria-label={draft.selected ? `Unselect ${draft.name}` : `Select ${draft.name}`}
                    className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      draft.selected
                        ? "border-[#1B4332] bg-[#1B4332] text-white"
                        : "border-stone-300 bg-white"
                    }`}
                  >
                    {draft.selected && <Check className="h-3.5 w-3.5" />}
                  </button>

                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) => updateDraft(draft.draftId, { name: e.target.value })}
                        className="min-w-[8rem] flex-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-sm font-semibold text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                      />
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={draft.quantity}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val > 0) {
                              updateDraft(draft.draftId, { quantity: val });
                            }
                          }}
                          aria-label="Quantity"
                          className="w-16 rounded-xl border border-stone-200 bg-stone-50 px-2 py-1.5 text-center text-xs font-semibold text-stone-800 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                        />
                        <input
                          type="text"
                          value={draft.unit}
                          onChange={(e) => updateDraft(draft.draftId, { unit: e.target.value })}
                          aria-label="Unit"
                          className="w-20 rounded-xl border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs font-medium text-stone-700 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-xl bg-stone-100 p-0.5">
                        {LOCATIONS.map((loc) => (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => updateDraft(draft.draftId, { location: loc })}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              draft.location === loc
                                ? "bg-[#1B4332] text-white shadow-xs"
                                : "text-stone-600 hover:text-stone-900"
                            }`}
                          >
                            {LOCATION_LABELS[loc]}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        {draft.recipeAmountHint && (
                          <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800">
                            Needed: {draft.recipeAmountHint}
                          </span>
                        )}
                        {draft.matchedFromCatalog && (
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                            From Memory
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer CTA */}
        <div className="border-t border-stone-200/80 bg-white px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={selectedDrafts.length === 0 || submitting}
            onClick={handleSubmit}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[#143326] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Adding to your pantry...
              </>
            ) : (
              <>
                <PackagePlus className="h-4 w-4" />
                Add {selectedDrafts.length}{" "}
                {selectedDrafts.length === 1 ? "Item" : "Items"} to Pantry &amp; Fridge
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
