"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Plus, Search, Sparkles, X } from "lucide-react";
import { normalizeName } from "@/lib/shelf-life";
import { buildStarterSpiceInput, STARTER_SPICE_GROUPS } from "@/lib/spices";
import type { InventoryItemWithProduct } from "@/lib/types";

interface QuickAddSpicesSheetProps {
  open: boolean;
  existingItems: InventoryItemWithProduct[];
  onClose: () => void;
  onAdded: (addedCount: number) => Promise<void>;
  onAddCustomSpice: (prefillName?: string) => void;
}

export function QuickAddSpicesSheet({
  open,
  existingItems,
  onClose,
  onAdded,
  onAddCustomSpice,
}: QuickAddSpicesSheetProps) {
  const [selectedNames, setSelectedNames] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedNames(new Set());
    setQuery("");
    setError(null);
  }, [open]);

  const existingNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of existingItems) {
      set.add(normalizeName(item.product.name));
      for (const alias of item.product.aliases) {
        set.add(normalizeName(alias));
      }
    }
    return set;
  }, [existingItems]);

  const trimmedQuery = query.trim();
  const normalizedQuery = normalizeName(trimmedQuery);

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return STARTER_SPICE_GROUPS;
    return STARTER_SPICE_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => normalizeName(item.name).includes(normalizedQuery)),
    })).filter((group) => group.items.length > 0);
  }, [normalizedQuery]);

  const allItemsByName = useMemo(() => {
    const map = new Map<string, { name: string; unit?: string }>();
    for (const group of STARTER_SPICE_GROUPS) {
      for (const item of group.items) {
        map.set(item.name, item);
      }
    }
    return map;
  }, []);

  if (!open) return null;

  function toggleSpice(name: string) {
    if (existingNameSet.has(normalizeName(name))) return;
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  }

  function toggleGroup(groupId: string) {
    const group = STARTER_SPICE_GROUPS.find((g) => g.id === groupId);
    if (!group) return;
    const available = group.items
      .map((i) => i.name)
      .filter((name) => !existingNameSet.has(normalizeName(name)));
    if (available.length === 0) return;

    setSelectedNames((prev) => {
      const next = new Set(prev);
      const allSelected = available.every((name) => next.has(name));
      if (allSelected) {
        for (const name of available) next.delete(name);
      } else {
        for (const name of available) next.add(name);
      }
      return next;
    });
  }

  async function handleAddSelected() {
    if (selectedNames.size === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const items = Array.from(selectedNames).map((name) => {
        const meta = allItemsByName.get(name);
        return buildStarterSpiceInput(name, meta?.unit);
      });

      const res = await fetch("/api/inventory/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to add spices");
      }

      const data = (await res.json()) as { addedCount: number };
      await onAdded(data.addedCount);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add spices");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 px-5 pt-5 pb-3.5">
          <div>
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-orange-600" />
              <h2 className="text-lg font-bold text-stone-900">Quick-Add Spices</h2>
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              Tap the spices & seasonings already in your kitchen to stock your rack at once.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick-add spices"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search filter */}
        <div className="border-b border-stone-100 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter spices… e.g. cumin, paprika, oregano"
              className="w-full rounded-xl border border-stone-200 bg-stone-50/70 py-2 pr-8 pl-9 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear spice filter"
                className="absolute top-1/2 right-2.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-stone-200 text-stone-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable spice checklist */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          {filteredGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-200 bg-stone-50/70 p-5 text-center">
              <p className="text-xs font-medium text-stone-600">
                &ldquo;{trimmedQuery}&rdquo; isn&apos;t in the starter list.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAddCustomSpice(trimmedQuery);
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#143326]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add &ldquo;{trimmedQuery}&rdquo; as a custom spice
              </button>
            </div>
          ) : (
            filteredGroups.map((group) => {
              const availableInGroup = group.items
                .map((i) => i.name)
                .filter((name) => !existingNameSet.has(normalizeName(name)));
              const allGroupSelected =
                availableInGroup.length > 0 &&
                availableInGroup.every((name) => selectedNames.has(name));

              return (
                <div key={group.id}>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-bold tracking-wide text-stone-500 uppercase">
                      {group.label}
                    </h3>
                    {availableInGroup.length > 0 && !normalizedQuery && (
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.id)}
                        className="text-[11px] font-semibold text-[#1B4332] hover:underline"
                      >
                        {allGroupSelected ? "Clear" : "Select all"}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {group.items.map((item) => {
                      const alreadyHave = existingNameSet.has(normalizeName(item.name));
                      const isSelected = selectedNames.has(item.name);

                      return (
                        <button
                          key={item.name}
                          type="button"
                          disabled={alreadyHave}
                          onClick={() => toggleSpice(item.name)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            alreadyHave
                              ? "cursor-default border-stone-200 bg-stone-100 text-stone-400"
                              : isSelected
                              ? "border-[#1B4332] bg-[#1B4332] text-white shadow-xs"
                              : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50 active:scale-95"
                          }`}
                        >
                          {(isSelected || alreadyHave) && (
                            <Check
                              className={`h-3.5 w-3.5 ${
                                alreadyHave ? "text-emerald-600" : "text-emerald-200"
                              }`}
                            />
                          )}
                          <span>{item.name}</span>
                          {alreadyHave && (
                            <span className="text-[10px] font-normal text-stone-400">have</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Footer */}
        <div className="border-t border-stone-100 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error && (
            <p className="mb-2.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onAddCustomSpice(trimmedQuery);
              }}
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-2xl border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Custom
            </button>
            <button
              type="button"
              disabled={selectedNames.size === 0 || submitting}
              onClick={handleAddSelected}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#143326] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Adding…
                </>
              ) : selectedNames.size === 0 ? (
                "Select spices to add"
              ) : (
                `Add ${selectedNames.size} ${selectedNames.size === 1 ? "Spice" : "Spices"}`
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
