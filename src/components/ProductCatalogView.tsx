"use client";

import { useRef, useState } from "react";
import {
  BookOpen,
  Camera,
  Cloud,
  Database,
  Download,
  LogOut,
  ReceiptText,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { formatDurationDays, formatShortDate } from "@/lib/format";
import {
  CATEGORY_LABELS,
  LOCATION_LABELS,
  type Product,
  type ReceiptScanRecord,
} from "@/lib/types";

interface ProductCatalogViewProps {
  products: Product[];
  recentScans: ReceiptScanRecord[];
  geminiConfigured: boolean;
  storageMode: "supabase" | "sqlite";
  authEnabled: boolean;
  userEmail: string | null;
  onQuickAddProduct: (productName: string) => void;
  onOpenReceiptScanner: () => void;
  onImported: (result: {
    productsImported: number;
    itemsImported: number;
    recipesImported?: number;
  }) => Promise<void>;
}

export function ProductCatalogView({
  products,
  recentScans,
  geminiConfigured,
  storageMode,
  authEnabled,
  userEmail,
  onQuickAddProduct,
  onOpenReceiptScanner,
  onImported,
}: ProductCatalogViewProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  async function handleImportFile(file: File | null) {
    if (!file) return;
    setImporting(true);
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json().catch(() => ({}))) as {
        productsImported?: number;
        itemsImported?: number;
        recipesImported?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Could not import backup file.");
      }
      await onImported({
        productsImported: data.productsImported ?? 0,
        itemsImported: data.itemsImported ?? 0,
        recipesImported: data.recipesImported ?? 0,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Invalid JSON backup file.");
    } finally {
      setImporting(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = userEmail ? "/login" : "/unlock";
  }

  return (
    <div className="space-y-4">
      {/* Live Receipt Scanner Card */}
      <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B4332] text-white">
              <Camera className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-stone-900">Receipt Scanner</h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    geminiConfigured
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {geminiConfigured ? "Gemini ready" : "Needs API key"}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                Snap a grocery receipt to bulk-add items and automatically teach your pantry store
                abbreviations.
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenReceiptScanner}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#143326] active:scale-[0.99]"
        >
          <Camera className="h-4 w-4" />
          Scan a Receipt
        </button>
      </div>

      {/* Account, Storage & Backup Controls */}
      <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
              {storageMode === "supabase" ? (
                <Cloud className="h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <Database className="h-4 w-4 shrink-0 text-stone-500" />
              )}
              <span className="truncate">
                {userEmail
                  ? userEmail
                  : storageMode === "supabase"
                  ? "Supabase Cloud"
                  : "Local SQLite Storage"}
              </span>
            </div>
            {userEmail && (
              <p className="mt-0.5 pl-6 text-[11px] text-stone-400">
                Private pantry synced to cloud
              </p>
            )}
          </div>

          {authEnabled && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-stone-100 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          )}
        </div>

        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            e.target.value = "";
            void handleImportFile(file);
          }}
        />

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload App
          </button>
          <a
            href="/api/export"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 active:scale-[0.98]"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </a>
          <button
            type="button"
            disabled={importing}
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 active:scale-[0.98] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? "Importing…" : "Import"}
          </button>
        </div>

        {importError && (
          <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
            {importError}
          </p>
        )}
      </div>

      {/* Recent Scans */}
      {recentScans.length > 0 && (
        <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-stone-800">
            <ReceiptText className="h-3.5 w-3.5 text-emerald-700" />
            <span>Recent Receipt Scans</span>
          </div>
          <div className="space-y-1.5">
            {recentScans.slice(0, 5).map((scan) => (
              <div
                key={scan.id}
                className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-xs"
              >
                <span className="font-medium text-stone-800">
                  {scan.storeName || "Grocery Receipt"}
                </span>
                <span className="text-stone-500">
                  {scan.itemCount} {scan.itemCount === 1 ? "item" : "items"} ·{" "}
                  {formatShortDate(scan.purchasedAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Product Memory Header */}
      <div>
        <h2 className="text-sm font-bold text-stone-900">
          Remembered Products ({products.length})
        </h2>
        <p className="text-xs text-stone-500">
          Re-adding any of these auto-fills your preferred location and shelf life.
        </p>
      </div>

      {products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center">
          <BookOpen className="mx-auto h-7 w-7 text-stone-300" />
          <p className="mt-2 text-sm font-semibold text-stone-700">No products remembered yet</p>
          <p className="mt-1 text-xs text-stone-500">
            Items you add or scan automatically build your product catalog here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {products.map((product) => (
            <div
              key={product.id}
              className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-stone-900">{product.name}</h3>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {CATEGORY_LABELS[product.category]} · Default:{" "}
                    <span className="font-medium text-stone-700">
                      {LOCATION_LABELS[product.defaultLocation]}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickAddProduct(product.name)}
                  className="rounded-xl bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-200"
                >
                  + Restock
                </button>
              </div>

              <div className="mt-3 grid grid-cols-4 gap-1.5 text-center">
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <div className="text-[10px] text-stone-400">Pantry</div>
                  <div className="text-xs font-semibold text-stone-700">
                    {formatDurationDays(product.pantryDays)}
                  </div>
                </div>
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <div className="text-[10px] text-stone-400">Fridge</div>
                  <div className="text-xs font-semibold text-stone-700">
                    {formatDurationDays(product.fridgeDays)}
                  </div>
                </div>
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <div className="text-[10px] text-stone-400">Opened</div>
                  <div className="text-xs font-semibold text-stone-700">
                    {formatDurationDays(product.openedFridgeDays ?? product.openedPantryDays)}
                  </div>
                </div>
                <div className="rounded-lg bg-stone-50 px-2 py-1.5">
                  <div className="text-[10px] text-stone-400">Freezer</div>
                  <div className="text-xs font-semibold text-stone-700">
                    {formatDurationDays(product.freezerDays)}
                  </div>
                </div>
              </div>

              {product.aliases.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Sparkles className="h-3 w-3 text-emerald-700" />
                  {product.aliases.map((alias) => (
                    <span
                      key={alias}
                      className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-900"
                    >
                      {alias}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
