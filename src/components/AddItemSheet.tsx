"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Sparkles, X } from "lucide-react";
import { formatDurationDays } from "@/lib/format";
import { CATEGORY_FALLBACK_RULES, inferShelfLifeFromName } from "@/lib/shelf-life";
import {
  CATEGORY_LABELS,
  LOCATION_LABELS,
  type AddInventoryInput,
  type ProductCategory,
  type ShelfLifeSuggestion,
  type StorageLocation,
} from "@/lib/types";

interface AddItemSheetProps {
  open: boolean;
  initialName?: string;
  defaultCategory?: ProductCategory;
  geminiConfigured?: boolean;
  onClose: () => void;
  onAdded: (input: AddInventoryInput) => Promise<void>;
}

function parseOptionalInt(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const num = Number.parseInt(trimmed, 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function AddItemSheet({
  open,
  initialName = "",
  defaultCategory,
  geminiConfigured = false,
  onClose,
  onAdded,
}: AddItemSheetProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [selectedProductId, setSelectedProductId] = useState<string | undefined>(undefined);
  const [suggestions, setSuggestions] = useState<ShelfLifeSuggestion[]>([]);
  const [activeSuggestion, setActiveSuggestion] = useState<ShelfLifeSuggestion | null>(null);

  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("item");
  const [location, setLocation] = useState<StorageLocation>("fridge");
  const [category, setCategory] = useState<ProductCategory>("other");
  const [isOpened, setIsOpened] = useState(false);
  const [printedExpirationDate, setPrintedExpirationDate] = useState("");
  const [notes, setNotes] = useState("");

  // Shelf-life rules (editable so user can teach the pantry)
  const [showRules, setShowRules] = useState(false);
  const [pantryDays, setPantryDays] = useState("");
  const [fridgeDays, setFridgeDays] = useState("");
  const [freezerDays, setFreezerDays] = useState("");
  const [openedPantryDays, setOpenedPantryDays] = useState("");
  const [openedFridgeDays, setOpenedFridgeDays] = useState("");
  const [refrigerateAfterOpening, setRefrigerateAfterOpening] = useState(false);
  const [rulesEdited, setRulesEdited] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [inferringAi, setInferringAi] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAskGeminiShelfLife() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setInferringAi(true);
    try {
      const res = await fetch("/api/shelf-life/infer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { suggestion?: ShelfLifeSuggestion };
      if (data.suggestion) {
        applySuggestion(data.suggestion);
        setRulesEdited(true);
      }
    } finally {
      setInferringAi(false);
    }
  }

  function applySuggestion(s: ShelfLifeSuggestion) {
    setActiveSuggestion(s);
    setSelectedProductId(s.productId);
    setLocation(s.defaultLocation);
    setUnit(s.defaultUnit);
    setCategory(s.category);
    setPantryDays(s.pantryDays !== null ? String(s.pantryDays) : "");
    setFridgeDays(s.fridgeDays !== null ? String(s.fridgeDays) : "");
    setFreezerDays(s.freezerDays !== null ? String(s.freezerDays) : "");
    setOpenedPantryDays(s.openedPantryDays !== null ? String(s.openedPantryDays) : "");
    setOpenedFridgeDays(s.openedFridgeDays !== null ? String(s.openedFridgeDays) : "");
    setRefrigerateAfterOpening(s.refrigerateAfterOpening);
    setRulesEdited(false);
  }

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setSelectedProductId(undefined);
    setQuantity("1");
    setIsOpened(false);
    setPrintedExpirationDate("");
    setNotes("");
    setShowRules(false);
    setRulesEdited(false);
    setError(null);
    if (initialName.trim()) {
      const inferred = inferShelfLifeFromName(initialName, defaultCategory ?? "other");
      applySuggestion(inferred);
    } else if (defaultCategory) {
      const defaults = CATEGORY_FALLBACK_RULES[defaultCategory];
      setActiveSuggestion(null);
      setLocation(defaults.defaultLocation);
      setUnit(defaults.defaultUnit);
      setCategory(defaults.category);
      setPantryDays(defaults.pantryDays !== null ? String(defaults.pantryDays) : "");
      setFridgeDays(defaults.fridgeDays !== null ? String(defaults.fridgeDays) : "");
      setFreezerDays(defaults.freezerDays !== null ? String(defaults.freezerDays) : "");
      setOpenedPantryDays(
        defaults.openedPantryDays !== null ? String(defaults.openedPantryDays) : ""
      );
      setOpenedFridgeDays(
        defaults.openedFridgeDays !== null ? String(defaults.openedFridgeDays) : ""
      );
      setRefrigerateAfterOpening(defaults.refrigerateAfterOpening);
    } else {
      setActiveSuggestion(null);
      setLocation("fridge");
      setUnit("item");
      setCategory("other");
    }

    // Only auto-focus on fine-pointer (desktop) devices so mobile keyboards don't jump the sheet
    if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      requestAnimationFrame(() => nameInputRef.current?.focus());
    }
  }, [open, initialName, defaultCategory]);

  useEffect(() => {
    if (!open) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products?suggest=1&q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions: ShelfLifeSuggestion[] };
        setSuggestions(data.suggestions ?? []);

        // Automatically apply best match if user hasn't manually tweaked rules yet
        if (!rulesEdited && !selectedProductId) {
          const top = data.suggestions?.[0];
          if (top) {
            setActiveSuggestion(top);
            setLocation(top.defaultLocation);
            setUnit(top.defaultUnit);
            setCategory(top.category);
            setPantryDays(top.pantryDays !== null ? String(top.pantryDays) : "");
            setFridgeDays(top.fridgeDays !== null ? String(top.fridgeDays) : "");
            setFreezerDays(top.freezerDays !== null ? String(top.freezerDays) : "");
            setOpenedPantryDays(
              top.openedPantryDays !== null ? String(top.openedPantryDays) : ""
            );
            setOpenedFridgeDays(
              top.openedFridgeDays !== null ? String(top.openedFridgeDays) : ""
            );
            setRefrigerateAfterOpening(top.refrigerateAfterOpening);
          } else {
            const fallback = inferShelfLifeFromName(trimmed, defaultCategory ?? "other");
            setActiveSuggestion(fallback);
            setLocation(fallback.defaultLocation);
            setUnit(fallback.defaultUnit);
            setCategory(fallback.category);
            setPantryDays(fallback.pantryDays !== null ? String(fallback.pantryDays) : "");
            setFridgeDays(fallback.fridgeDays !== null ? String(fallback.fridgeDays) : "");
            setFreezerDays(fallback.freezerDays !== null ? String(fallback.freezerDays) : "");
            setOpenedPantryDays(
              fallback.openedPantryDays !== null ? String(fallback.openedPantryDays) : ""
            );
            setOpenedFridgeDays(
              fallback.openedFridgeDays !== null ? String(fallback.openedFridgeDays) : ""
            );
            setRefrigerateAfterOpening(fallback.refrigerateAfterOpening);
          }
        }
      } catch {
        // ignore abort errors
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [name, open, rulesEdited, selectedProductId, defaultCategory]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter an item name.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const parsedQty = Number.parseFloat(quantity);
      const payload: AddInventoryInput = {
        name: name.trim(),
        productId: selectedProductId,
        quantity: Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1,
        unit: unit.trim() || "item",
        location,
        category,
        isOpened,
        printedExpirationDate: printedExpirationDate || null,
        notes: notes.trim() || null,
      };

      if (rulesEdited) {
        payload.pantryDays = parseOptionalInt(pantryDays);
        payload.fridgeDays = parseOptionalInt(fridgeDays);
        payload.freezerDays = parseOptionalInt(freezerDays);
        payload.openedPantryDays = parseOptionalInt(openedPantryDays);
        payload.openedFridgeDays = parseOptionalInt(openedFridgeDays);
        payload.refrigerateAfterOpening = refrigerateAfterOpening;
      }

      await onAdded(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add item");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5">
        <div className="flex items-center justify-between pb-3">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              {defaultCategory === "spices" ? "Add Spice or Seasoning" : "Add to Pantry"}
            </h2>
            <p className="text-xs text-stone-500">
              Shelf life is auto-inferred or recalled from your pantry memory.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add item sheet"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Item Name + Autocomplete */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700">
              Item name
            </label>
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSelectedProductId(undefined);
              }}
              placeholder={
                defaultCategory === "spices"
                  ? "e.g. Smoked Paprika, Ground Cumin, Za'atar"
                  : "e.g. Oat Milk, Chicken Breast, Pasta Sauce"
              }
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus:outline-none sm:text-sm"
            />

            {suggestions.length > 0 && name.trim().length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {suggestions.slice(0, 4).map((s) => (
                  <button
                    key={`${s.source}-${s.matchedName}`}
                    type="button"
                    onClick={() => {
                      setName(s.matchedName);
                      applySuggestion(s);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                      s.source === "catalog"
                        ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    <span>{s.matchedName}</span>
                    <span className="text-[10px] opacity-70">
                      {s.source === "catalog" ? "remembered" : LOCATION_LABELS[s.defaultLocation]}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {activeSuggestion && name.trim().length > 0 && (
              <div className="mt-2 flex items-start justify-between gap-2 rounded-xl bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 ring-1 ring-inset ring-emerald-200/70">
                <div className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <div>
                    <span className="font-semibold">
                      {activeSuggestion.source === "catalog"
                        ? "Remembered from your pantry:"
                        : activeSuggestion.source === "ai"
                        ? "Gemini shelf-life estimate:"
                        : "Inferred shelf life:"}
                    </span>{" "}
                    {activeSuggestion.pantryDays === null &&
                    activeSuggestion.fridgeDays === null &&
                    activeSuggestion.freezerDays === null ? (
                      "No expiration (keeps indefinitely)"
                    ) : (
                      <>
                        Unopened{" "}
                        {formatDurationDays(
                          location === "fridge"
                            ? activeSuggestion.fridgeDays
                            : location === "freezer"
                            ? activeSuggestion.freezerDays
                            : activeSuggestion.pantryDays
                        )}{" "}
                        · Opened{" "}
                        {formatDurationDays(
                          location === "pantry" && !activeSuggestion.refrigerateAfterOpening
                            ? activeSuggestion.openedPantryDays
                            : activeSuggestion.openedFridgeDays
                        )}
                        {activeSuggestion.freezerDays
                          ? ` · Frozen ${formatDurationDays(activeSuggestion.freezerDays)}`
                          : ""}
                        {activeSuggestion.refrigerateAfterOpening && location === "pantry"
                          ? " · Refrigerate after opening"
                          : ""}
                      </>
                    )}
                  </div>
                </div>
                {geminiConfigured && activeSuggestion.source === "category_fallback" && (
                  <button
                    type="button"
                    disabled={inferringAi}
                    onClick={handleAskGeminiShelfLife}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-emerald-900 shadow-xs ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    {inferringAi ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Sparkles className="h-3 w-3" />
                    )}
                    AI Estimate
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Storage location segmented control */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700">
              Where are you storing it?
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(["fridge", "pantry", "freezer"] as StorageLocation[]).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setLocation(loc)}
                  className={`rounded-xl py-2.5 text-xs font-semibold transition ${
                    location === loc
                      ? "bg-[#1B4332] text-white shadow-xs"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200/80"
                  }`}
                >
                  {LOCATION_LABELS[loc]}
                </button>
              ))}
            </div>
          </div>

          {/* Quantity & Unit */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Quantity
              </label>
              <input
                type="number"
                step="any"
                min="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Unit
              </label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="carton, bag, jar, count"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          {/* Printed Expiration + Opened toggle */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                Printed expiration{" "}
                <span className="font-normal text-stone-400">(optional)</span>
              </label>
              <input
                type="date"
                value={printedExpirationDate}
                onChange={(e) => setPrintedExpirationDate(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-stone-700">Already opened?</span>
                <input
                  type="checkbox"
                  checked={isOpened}
                  onChange={(e) => setIsOpened(e.target.checked)}
                  className="h-4 w-4 accent-[#1B4332]"
                />
              </label>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-700">
              Notes <span className="font-normal text-stone-400">(optional)</span>
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Trader Joe's, bottom shelf, half full"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-base placeholder:text-stone-400 focus:border-emerald-700 focus:outline-none sm:text-sm"
            />
          </div>

          {/* Collapsible shelf-life rule customization */}
          <div className="rounded-2xl border border-stone-200 bg-stone-50/70">
            <button
              type="button"
              onClick={() => setShowRules((prev) => !prev)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-stone-700"
            >
              <span>Customize shelf-life memory (days)</span>
              {showRules ? (
                <ChevronUp className="h-4 w-4 text-stone-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-stone-400" />
              )}
            </button>

            {showRules && (
              <div className="space-y-3 border-t border-stone-200 px-3.5 py-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-stone-600">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value as ProductCategory);
                      setRulesEdited(true);
                    }}
                    className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-base sm:text-xs"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-stone-600">
                      Pantry (unopened)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={pantryDays}
                      onChange={(e) => {
                        setPantryDays(e.target.value);
                        setRulesEdited(true);
                      }}
                      placeholder="—"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-stone-600">
                      Fridge (unopened)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={fridgeDays}
                      onChange={(e) => {
                        setFridgeDays(e.target.value);
                        setRulesEdited(true);
                      }}
                      placeholder="—"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-stone-600">
                      Freezer
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={freezerDays}
                      onChange={(e) => {
                        setFreezerDays(e.target.value);
                        setRulesEdited(true);
                      }}
                      placeholder="—"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-stone-600">
                      Opened (fridge)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={openedFridgeDays}
                      onChange={(e) => {
                        setOpenedFridgeDays(e.target.value);
                        setRulesEdited(true);
                      }}
                      placeholder="—"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-stone-600">
                      Opened (pantry)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={openedPantryDays}
                      onChange={(e) => {
                        setOpenedPantryDays(e.target.value);
                        setRulesEdited(true);
                      }}
                      placeholder="—"
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={refrigerateAfterOpening}
                    onChange={(e) => {
                      setRefrigerateAfterOpening(e.target.checked);
                      setRulesEdited(true);
                    }}
                    className="h-4 w-4 accent-[#1B4332]"
                  />
                  <span>Move from pantry to fridge automatically when opened</span>
                </label>
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-2xl bg-[#1B4332] py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#143326] active:scale-[0.99] disabled:opacity-60"
          >
            {submitting ? "Adding..." : "Add Item"}
          </button>
        </form>
      </div>
    </div>
  );
}
