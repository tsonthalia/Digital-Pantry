"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  PackageOpen,
  Refrigerator,
  Snowflake,
  Trash2,
  Warehouse,
  X,
} from "lucide-react";
import {
  formatCountdown,
  formatExpirationSource,
  formatShortDate,
  freshnessBadgeClasses,
} from "@/lib/format";
import { computeLocationTransition } from "@/lib/shelf-life";
import {
  CATEGORY_LABELS,
  LOCATION_LABELS,
  type InventoryItemWithProduct,
  type ProductCategory,
  type StorageLocation,
} from "@/lib/types";

interface ItemDetailSheetProps {
  item: InventoryItemWithProduct | null;
  onClose: () => void;
  onSaveItem: (
    id: string,
    updates: Record<string, unknown>,
    productUpdates?: Record<string, unknown>
  ) => Promise<void>;
  onMarkOpened: (item: InventoryItemWithProduct) => Promise<void>;
  onMoveLocation: (item: InventoryItemWithProduct, toLocation: StorageLocation) => Promise<void>;
  onDelete: (item: InventoryItemWithProduct) => Promise<void>;
}

function parseOptionalInt(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function ItemDetailSheet({
  item,
  onClose,
  onSaveItem,
  onMarkOpened,
  onMoveLocation,
  onDelete,
}: ItemDetailSheetProps) {
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [printedDate, setPrintedDate] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [notes, setNotes] = useState("");
  const [category, setCategory] = useState<ProductCategory>("other");

  // Product memory editing
  const [showMemory, setShowMemory] = useState(false);
  const [pantryDays, setPantryDays] = useState("");
  const [fridgeDays, setFridgeDays] = useState("");
  const [freezerDays, setFreezerDays] = useState("");
  const [openedFridgeDays, setOpenedFridgeDays] = useState("");
  const [openedPantryDays, setOpenedPantryDays] = useState("");
  const [refrigerateAfterOpening, setRefrigerateAfterOpening] = useState(false);
  const [aliasesText, setAliasesText] = useState("");

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setPrintedDate(item.printedExpirationDate ?? "");
    setEffectiveDate(item.effectiveExpirationDate ?? "");
    setNotes(item.notes ?? "");
    setCategory(item.product.category);

    setShowMemory(false);
    setPantryDays(item.product.pantryDays !== null ? String(item.product.pantryDays) : "");
    setFridgeDays(item.product.fridgeDays !== null ? String(item.product.fridgeDays) : "");
    setFreezerDays(item.product.freezerDays !== null ? String(item.product.freezerDays) : "");
    setOpenedFridgeDays(
      item.product.openedFridgeDays !== null ? String(item.product.openedFridgeDays) : ""
    );
    setOpenedPantryDays(
      item.product.openedPantryDays !== null ? String(item.product.openedPantryDays) : ""
    );
    setRefrigerateAfterOpening(item.product.refrigerateAfterOpening);
    setAliasesText(item.product.aliases.join(", "));
  }, [item]);

  if (!item) return null;

  async function handleSave(e: React.FormEvent) {
    if (!item) return;
    e.preventDefault();
    setSaving(true);
    try {
      const parsedQty = Number.parseFloat(quantity);
      const itemUpdates: Record<string, unknown> = {
        quantity: Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : item.quantity,
        unit: unit.trim() || item.unit,
        printedExpirationDate: printedDate || null,
        notes: notes.trim() || null,
      };

      if ((effectiveDate || null) !== item.effectiveExpirationDate) {
        itemUpdates.effectiveExpirationDate = effectiveDate || null;
        itemUpdates.expirationSource = "manual";
      }

      const categoryChanged = category !== item.product.category;
      const productUpdates =
        showMemory || categoryChanged
          ? {
              ...(categoryChanged ? { category } : {}),
              ...(showMemory
                ? {
                    category,
                    pantryDays: parseOptionalInt(pantryDays),
                    fridgeDays: parseOptionalInt(fridgeDays),
                    freezerDays: parseOptionalInt(freezerDays),
                    openedFridgeDays: parseOptionalInt(openedFridgeDays),
                    openedPantryDays: parseOptionalInt(openedPantryDays),
                    refrigerateAfterOpening,
                    aliases: aliasesText
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  }
                : {}),
            }
          : undefined;

      await onSaveItem(item.id, itemUpdates, productUpdates);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-stone-900">{item.product.name}</h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${freshnessBadgeClasses(
                  item.freshnessStatus
                )}`}
              >
                {formatCountdown(item.daysUntilExpiration)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              Added {formatShortDate(item.addedAt)}
              {item.isOpened && item.openedAt ? ` · Opened ${formatShortDate(item.openedAt)}` : " · Unopened"}
              {" · "}
              {formatExpirationSource(item.expirationSource)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item details"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Dynamic Storage & Lifecycle Transitions */}
        <div className="mb-4 rounded-2xl bg-stone-50 p-3.5 ring-1 ring-inset ring-stone-200/80">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-700">
              Location & Expiration Preview
            </span>
            {!item.isOpened && (
              <button
                type="button"
                onClick={async () => {
                  await onMarkOpened(item);
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <PackageOpen className="h-3.5 w-3.5" />
                Mark Opened
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["fridge", "pantry", "freezer"] as StorageLocation[]).map((loc) => {
              const isCurrent = item.location === loc;
              const preview = isCurrent
                ? { effectiveExpirationDate: item.effectiveExpirationDate }
                : computeLocationTransition({
                    rules: item.product,
                    fromLocation: item.location,
                    toLocation: loc,
                    isOpened: item.isOpened,
                    printedExpirationDate: item.printedExpirationDate,
                    currentEffectiveDate: item.effectiveExpirationDate,
                  });

              return (
                <button
                  key={loc}
                  type="button"
                  disabled={isCurrent}
                  onClick={async () => {
                    await onMoveLocation(item, loc);
                    onClose();
                  }}
                  className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                    isCurrent
                      ? "border-[#1B4332] bg-[#1B4332] text-white"
                      : "border-stone-200 bg-white text-stone-700 hover:border-emerald-700 hover:bg-emerald-50/40"
                  }`}
                >
                  {loc === "fridge" && <Refrigerator className="mb-1 h-4 w-4" />}
                  {loc === "freezer" && <Snowflake className="mb-1 h-4 w-4" />}
                  {loc === "pantry" && <Warehouse className="mb-1 h-4 w-4" />}
                  <span className="text-xs font-semibold">{LOCATION_LABELS[loc]}</span>
                  <span
                    className={`mt-0.5 text-[10px] ${
                      isCurrent ? "text-emerald-100" : "text-stone-400"
                    }`}
                  >
                    {isCurrent
                      ? "Current"
                      : `→ ${formatShortDate(preview.effectiveExpirationDate)}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Editable fields */}
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Quantity</label>
              <input
                type="number"
                step="any"
                min="0"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Current expiration
              </label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">
                Printed best-by
              </label>
              <input
                type="date"
                value={printedDate}
                onChange={(e) => setPrintedDate(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ProductCategory)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
            >
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-700">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note for this item..."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-base focus:border-emerald-700 focus:outline-none sm:text-sm"
            />
          </div>

          {/* Product shelf-life memory accordion */}
          <div className="rounded-2xl border border-stone-200 bg-stone-50/70">
            <button
              type="button"
              onClick={() => setShowMemory((prev) => !prev)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-stone-700"
            >
              <span>Product shelf-life memory & receipt aliases</span>
              {showMemory ? (
                <ChevronUp className="h-4 w-4 text-stone-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-stone-400" />
              )}
            </button>

            {showMemory && (
              <div className="space-y-3 border-t border-stone-200 px-3.5 py-3">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-stone-600">Pantry (d)</label>
                    <input
                      type="number"
                      min="1"
                      value={pantryDays}
                      onChange={(e) => setPantryDays(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-stone-600">Fridge (d)</label>
                    <input
                      type="number"
                      min="1"
                      value={fridgeDays}
                      onChange={(e) => setFridgeDays(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-stone-600">Freezer (d)</label>
                    <input
                      type="number"
                      min="1"
                      value={freezerDays}
                      onChange={(e) => setFreezerDays(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-stone-600">
                      Opened in fridge (d)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={openedFridgeDays}
                      onChange={(e) => setOpenedFridgeDays(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-stone-600">
                      Opened in pantry (d)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={openedPantryDays}
                      onChange={(e) => setOpenedPantryDays(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-stone-600">
                    Receipt / search aliases (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={aliasesText}
                    onChange={(e) => setAliasesText(e.target.value)}
                    placeholder="e.g. TJ ORG OAT BEV, Oatly"
                    className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-base sm:text-xs"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={refrigerateAfterOpening}
                    onChange={(e) => setRefrigerateAfterOpening(e.target.checked)}
                    className="h-4 w-4 accent-[#1B4332]"
                  />
                  <span>Move from pantry to fridge when opened</span>
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={async () => {
                await onDelete(item);
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-4 w-4" />
              Used Up
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-2xl bg-[#1B4332] py-3 text-sm font-semibold text-white hover:bg-[#143326] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
