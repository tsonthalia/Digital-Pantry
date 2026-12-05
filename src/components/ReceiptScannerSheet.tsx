"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  ReceiptText,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { formatDurationDays } from "@/lib/format";
import {
  LOCATION_LABELS,
  type CommitReceiptItemInput,
  type ParsedReceiptItem,
  type ParsedReceiptResult,
  type StorageLocation,
} from "@/lib/types";

interface ReceiptScannerSheetProps {
  open: boolean;
  geminiConfigured: boolean;
  onClose: () => void;
  onCommitted: (summary: { addedCount: number; storeName: string | null }) => Promise<void>;
}

interface ReviewItem extends ParsedReceiptItem {
  clientId: string;
  selected: boolean;
}

/**
 * Resize huge phone camera photos (e.g. 12MP+) down to max 1600px JPEG
 * so uploads over Wi-Fi/cellular are fast while keeping receipt text sharp.
 */
async function compressReceiptImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 450 * 1024) {
    return file;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const el = new Image();
      el.onload = () => {
        URL.revokeObjectURL(url);
        resolve(el);
      };
      el.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      el.src = url;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.round(img.width * scale);
    const height = Math.round(img.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.86)
    );
    if (!blob) return file;

    return new File([blob], "receipt.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function ReceiptScannerSheet({
  open,
  geminiConfigured,
  onClose,
  onCommitted,
}: ReceiptScannerSheetProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<"capture" | "scanning" | "review">("capture");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [storeName, setStoreName] = useState("");
  const [purchasedAt, setPurchasedAt] = useState("");
  const [scanMode, setScanMode] = useState<"gemini" | "demo">("gemini");
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  function resetState() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setStep("capture");
    setStoreName("");
    setPurchasedAt("");
    setReviewItems([]);
    setError(null);
    setCommitting(false);
  }

  useEffect(() => {
    if (!open) {
      resetState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  function loadResultIntoReview(result: ParsedReceiptResult) {
    setStoreName(result.storeName ?? "");
    setPurchasedAt(result.purchasedAt);
    setScanMode(result.mode);
    setReviewItems(
      result.items.map((item, idx) => ({
        ...item,
        clientId: `${idx}-${item.rawLine}`,
        selected: item.isFood,
      }))
    );
    setStep("review");
  }

  async function handleFileSelected(file: File | null) {
    if (!file) return;
    setError(null);
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setStep("scanning");

    try {
      const optimized = await compressReceiptImage(file);
      const formData = new FormData();
      formData.append("image", optimized);

      const res = await fetch("/api/receipts/scan", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        result?: ParsedReceiptResult;
        error?: string;
      };

      if (!res.ok || !data.result) {
        throw new Error(data.error || "Could not read this receipt.");
      }

      if (data.result.items.length === 0) {
        throw new Error(
          "No grocery items were detected in that photo. Try retaking with clearer lighting."
        );
      }

      loadResultIntoReview(data.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to scan receipt");
      setStep("capture");
    }
  }

  async function handleDemoScan() {
    setError(null);
    setStep("scanning");
    try {
      const res = await fetch("/api/receipts/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demo: true }),
      });
      const data = (await res.json()) as {
        result?: ParsedReceiptResult;
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || "Failed to load sample receipt");
      }
      loadResultIntoReview(data.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sample receipt");
      setStep("capture");
    }
  }

  function updateReviewItem(clientId: string, patch: Partial<ReviewItem>) {
    setReviewItems((prev) =>
      prev.map((item) => (item.clientId === clientId ? { ...item, ...patch } : item))
    );
  }

  const selectedCount = reviewItems.filter((i) => i.selected && i.name.trim()).length;

  async function handleCommit() {
    const chosen = reviewItems.filter((i) => i.selected && i.name.trim());
    if (chosen.length === 0) return;

    setCommitting(true);
    setError(null);
    try {
      const payloadItems: CommitReceiptItemInput[] = chosen.map((item) => ({
        rawLine: item.rawLine,
        name: item.name.trim(),
        matchedProductId: item.matchedProductId,
        quantity: item.quantity,
        unit: item.unit.trim() || "item",
        location: item.location,
        category: item.category,
        pantryDays: item.pantryDays,
        fridgeDays: item.fridgeDays,
        freezerDays: item.freezerDays,
        openedPantryDays: item.openedPantryDays,
        openedFridgeDays: item.openedFridgeDays,
        refrigerateAfterOpening: item.refrigerateAfterOpening,
      }));

      const res = await fetch("/api/receipts/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeName: storeName.trim() || null,
          purchasedAt: purchasedAt || null,
          items: payloadItems,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        addedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to add receipt items");
      }

      await onCommitted({
        addedCount: data.addedCount ?? chosen.length,
        storeName: storeName.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add items");
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/45 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[93dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-[#1B4332]">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                {step === "review" ? "Review Receipt Items" : "Scan Grocery Receipt"}
              </h2>
              <p className="text-xs text-stone-500">
                {step === "review"
                  ? "Uncheck anything you don't want and confirm locations."
                  : "Snap a photo to add groceries & learn store abbreviations."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt scanner"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div
          className={`flex-1 overflow-y-auto overscroll-contain px-5 py-4 ${
            step !== "review" ? "pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-4" : ""
          }`}
        >
          {step === "capture" && (
            <div className="space-y-4">
              {!geminiConfigured && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-950">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div className="space-y-1">
                      <p className="font-semibold">Add your Gemini API key to scan live photos</p>
                      <p className="leading-relaxed text-amber-900/90">
                        Create a <code className="rounded bg-amber-100 px-1">.env.local</code> file
                        with <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY=...</code>{" "}
                        (free from Google AI Studio) and restart the server. You can still test the
                        full review flow right now with the sample receipt below.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Hidden native file inputs */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  void handleFileSelected(f);
                }}
              />
              <input
                ref={libraryInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  void handleFileSelected(f);
                }}
              />

              {/* Primary camera / upload cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald-700/30 bg-emerald-50/50 px-4 py-7 text-center transition hover:border-emerald-700/60 hover:bg-emerald-50 active:scale-[0.99]"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-white shadow-sm">
                    <Camera className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-stone-900">Take Photo</div>
                    <div className="mt-0.5 text-xs text-stone-500">Opens your phone camera</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => libraryInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-stone-50/70 px-4 py-7 text-center transition hover:border-stone-300 hover:bg-stone-100 active:scale-[0.99]"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-stone-700 shadow-xs ring-1 ring-stone-200">
                    <ImagePlus className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-stone-900">Choose Photo</div>
                    <div className="mt-0.5 text-xs text-stone-500">From gallery or files</div>
                  </div>
                </button>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  {error}
                </div>
              )}

              {/* Demo receipt button so user can test end-to-end immediately */}
              <div className="flex items-center justify-between rounded-2xl border border-stone-200/80 bg-stone-50/70 px-4 py-3">
                <div className="pr-3">
                  <div className="text-xs font-semibold text-stone-800">
                    Want to preview the review flow?
                  </div>
                  <div className="text-[11px] text-stone-500">
                    Loads a sample Trader Joe&apos;s receipt with abbreviations &amp; non-food items.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDemoScan}
                  className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-stone-800 shadow-xs ring-1 ring-stone-200 hover:bg-stone-100"
                >
                  Try Sample
                </button>
              </div>
            </div>
          )}

          {step === "scanning" && (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="mb-4 max-h-44 rounded-xl border border-stone-200 object-contain shadow-xs"
                />
              )}
              <Loader2 className="h-8 w-8 animate-spin text-[#1B4332]" />
              <p className="mt-3 text-sm font-bold text-stone-900">Reading your receipt…</p>
              <p className="mt-1 max-w-xs text-xs text-stone-500">
                Matching against your Product Memory and estimating storage locations &amp; shelf
                life.
              </p>
            </div>
          )}

          {step === "review" && (
            <div className="space-y-4">
              {scanMode === "demo" && (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span>
                    Sample receipt loaded — confirming will add checked items and learn their store
                    abbreviations.
                  </span>
                </div>
              )}

              {/* Store & Purchase Date */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                    Store
                  </label>
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="e.g. Trader Joe's"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-base font-medium focus:border-emerald-700 focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-stone-600">
                    Purchase Date
                  </label>
                  <input
                    type="date"
                    value={purchasedAt}
                    onChange={(e) => setPurchasedAt(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-base font-medium focus:border-emerald-700 focus:outline-none sm:text-xs"
                  />
                </div>
              </div>

              {/* Bulk select bar */}
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-stone-700">
                  {selectedCount} of {reviewItems.length} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setReviewItems((prev) => prev.map((i) => ({ ...i, selected: i.isFood })))
                    }
                    className="font-medium text-emerald-800 hover:underline"
                  >
                    Food only
                  </button>
                  <span className="text-stone-300">·</span>
                  <button
                    type="button"
                    onClick={resetState}
                    className="inline-flex items-center gap-1 font-medium text-stone-500 hover:text-stone-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Rescan
                  </button>
                </div>
              </div>

              {/* Extracted Item Checklist */}
              <div className="space-y-2.5">
                {reviewItems.map((item) => {
                  const shelfPreviewDays =
                    item.location === "fridge"
                      ? item.fridgeDays
                      : item.location === "freezer"
                      ? item.freezerDays
                      : item.pantryDays;

                  return (
                    <div
                      key={item.clientId}
                      className={`rounded-2xl border p-3 transition ${
                        item.selected
                          ? "border-stone-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                          : "border-stone-200/60 bg-stone-50/70 opacity-65"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateReviewItem(item.clientId, { selected: !item.selected })
                          }
                          aria-label={`Toggle ${item.name}`}
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            item.selected
                              ? "border-[#1B4332] bg-[#1B4332] text-white"
                              : "border-stone-300 bg-white text-transparent"
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>

                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) =>
                                updateReviewItem(item.clientId, { name: e.target.value })
                              }
                              className="min-w-[140px] flex-1 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-base font-semibold text-stone-900 focus:border-stone-300 focus:bg-white focus:outline-none sm:text-sm"
                            />
                            {item.matchedFromCatalog && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                                Remembered
                              </span>
                            )}
                            {!item.isFood && (
                              <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-semibold text-stone-600">
                                Non-food
                              </span>
                            )}
                          </div>

                          {item.rawLine && item.rawLine.toLowerCase() !== item.name.toLowerCase() && (
                            <p className="px-1 text-[11px] text-stone-400">
                              Receipt: &ldquo;{item.rawLine}&rdquo;
                            </p>
                          )}

                          {/* Quantity + Location controls */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="inline-flex items-center gap-1 rounded-xl bg-stone-100 p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateReviewItem(item.clientId, {
                                    quantity: Math.max(1, Number((item.quantity - 1).toFixed(2))),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-stone-700 hover:bg-white"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="px-1.5 text-xs font-semibold text-stone-800">
                                {item.quantity} {item.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateReviewItem(item.clientId, {
                                    quantity: Number((item.quantity + 1).toFixed(2)),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-lg text-stone-700 hover:bg-white"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <div className="inline-flex rounded-xl bg-stone-100 p-0.5">
                              {(["fridge", "pantry", "freezer"] as StorageLocation[]).map((loc) => (
                                <button
                                  key={loc}
                                  type="button"
                                  onClick={() => updateReviewItem(item.clientId, { location: loc })}
                                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                                    item.location === loc
                                      ? "bg-[#1B4332] text-white"
                                      : "text-stone-600 hover:text-stone-900"
                                  }`}
                                >
                                  {LOCATION_LABELS[loc]}
                                </button>
                              ))}
                            </div>
                          </div>

                          <p className="px-1 text-[11px] text-stone-500">
                            Shelf life: ~{formatDurationDays(shelfPreviewDays)} in{" "}
                            {LOCATION_LABELS[item.location].toLowerCase()}
                            {item.openedFridgeDays || item.openedPantryDays
                              ? ` · ${formatDurationDays(
                                  item.openedFridgeDays ?? item.openedPantryDays
                                )} opened`
                              : ""}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  {error}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer CTA for Review Step */}
        {step === "review" && (
          <div className="border-t border-stone-100 bg-white px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5">
            <button
              type="button"
              disabled={committing || selectedCount === 0}
              onClick={handleCommit}
              className="w-full rounded-2xl bg-[#1B4332] py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#143326] active:scale-[0.99] disabled:opacity-50"
            >
              {committing
                ? "Adding to Pantry..."
                : `Add ${selectedCount} ${selectedCount === 1 ? "Item" : "Items"} to Pantry`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
