"use client";

import { useState } from "react";
import {
  ArrowRightLeft,
  Minus,
  PackageOpen,
  Plus,
  Refrigerator,
  Snowflake,
  Warehouse,
} from "lucide-react";
import {
  formatCountdown,
  formatExpirationSource,
  formatQuantity,
  formatShortDate,
  freshnessBadgeClasses,
} from "@/lib/format";
import { LOCATION_LABELS, type InventoryItemWithProduct, type StorageLocation } from "@/lib/types";

interface InventoryCardProps {
  item: InventoryItemWithProduct;
  onSelect: (item: InventoryItemWithProduct) => void;
  onAdjustQuantity: (item: InventoryItemWithProduct, delta: number) => void;
  onMarkOpened: (item: InventoryItemWithProduct) => Promise<void>;
  onMoveLocation: (item: InventoryItemWithProduct, toLocation: StorageLocation) => void;
}

function LocationIcon({ location, className }: { location: StorageLocation; className?: string }) {
  if (location === "fridge") return <Refrigerator className={className} />;
  if (location === "freezer") return <Snowflake className={className} />;
  return <Warehouse className={className} />;
}

export function InventoryCard({
  item,
  onSelect,
  onAdjustQuantity,
  onMarkOpened,
  onMoveLocation,
}: InventoryCardProps) {
  const [opening, setOpening] = useState(false);
  const [showMoveMenu, setShowMoveMenu] = useState(false);

  const otherLocations = (["fridge", "freezer", "pantry"] as StorageLocation[]).filter(
    (loc) => loc !== item.location
  );

  return (
    <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:border-stone-300">
      {/* Main clickable body -> opens full detail & shelf-life editor */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(item)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(item);
          }
        }}
        className="cursor-pointer focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate text-[16px] font-semibold text-stone-900">
                {item.product.name}
              </h3>
              {item.product.category === "spices" && (
                <span className="inline-flex items-center rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-800 ring-1 ring-inset ring-orange-200/80">
                  Spice
                </span>
              )}
              {item.isOpened && (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200/80">
                  Opened
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1 font-medium text-stone-600">
                <LocationIcon location={item.location} className="h-3.5 w-3.5 text-stone-400" />
                {LOCATION_LABELS[item.location]}
              </span>
              {item.effectiveExpirationDate && (
                <>
                  <span className="text-stone-300">·</span>
                  <span>
                    {formatShortDate(item.effectiveExpirationDate)} ({formatExpirationSource(item.expirationSource)})
                  </span>
                </>
              )}
            </div>
          </div>

          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${freshnessBadgeClasses(
              item.freshnessStatus
            )}`}
          >
            {formatCountdown(item.daysUntilExpiration)}
          </span>
        </div>

        {item.notes && (
          <p className="mt-2 line-clamp-1 text-xs text-stone-500">{item.notes}</p>
        )}
      </div>

      {/* Fast 1-tap thumb actions */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
        {/* Quantity stepper */}
        <div className="inline-flex items-center rounded-xl bg-stone-100/90 p-0.5">
          <button
            type="button"
            aria-label={`Decrease ${item.product.name} quantity`}
            onClick={() => onAdjustQuantity(item, -1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white hover:shadow-xs active:scale-95"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[4.5rem] px-2 text-center text-xs font-semibold text-stone-800">
            {formatQuantity(item.quantity, item.unit)}
          </span>
          <button
            type="button"
            aria-label={`Increase ${item.product.name} quantity`}
            onClick={() => onAdjustQuantity(item, 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white hover:shadow-xs active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Open + Move actions */}
        <div className="flex items-center gap-1.5">
          {!item.isOpened && (
            <button
              type="button"
              disabled={opening}
              onClick={async () => {
                setOpening(true);
                try { await onMarkOpened(item); }
                finally { setOpening(false); }
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 ring-1 ring-inset ring-emerald-200/80 transition hover:bg-emerald-100 active:scale-95"
            >
              <PackageOpen className="h-3.5 w-3.5" />
              {opening ? "Opening…" : "Open"}
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoveMenu((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-stone-100 px-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-200/80 active:scale-95"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Move
            </button>

            {showMoveMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowMoveMenu(false)}
                />
                <div className="absolute right-0 bottom-11 z-20 w-44 rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
                  <div className="px-2 py-1 text-[11px] font-medium text-stone-400">
                    Move to…
                  </div>
                  {otherLocations.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => {
                        setShowMoveMenu(false);
                        onMoveLocation(item, loc);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-100"
                    >
                      <LocationIcon location={loc} className="h-3.5 w-3.5 text-stone-500" />
                      <span>{LOCATION_LABELS[loc]}</span>
                      <span className="ml-auto text-[10px] text-stone-400">
                        {loc === "freezer"
                          ? "extends"
                          : item.location === "freezer"
                          ? "thaws"
                          : "recalc"}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
