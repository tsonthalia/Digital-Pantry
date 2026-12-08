"use client";

import { useEffect, useState } from "react";
import {
  Camera,
  FileText,
  Link2,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { parseIngredientLine } from "@/lib/recipe-importer";
import {
  DEFAULT_RECIPE_CATEGORIES,
  type CreateRecipeInput,
  type Recipe,
  type RecipeIngredient,
  type RecipeSourceType,
} from "@/lib/types";

interface RecipeImportSheetProps {
  open: boolean;
  initialMode: "url" | "text" | "manual";
  editingRecipe: Recipe | null;
  existingCategories: string[];
  preferredStores: string[];
  onClose: () => void;
  onSave: (
    input: CreateRecipeInput,
    options: { editingId?: string; addToWeeklyPlan: boolean }
  ) => Promise<void>;
}

export function RecipeImportSheet({
  open,
  initialMode,
  editingRecipe,
  existingCategories,
  preferredStores,
  onClose,
  onSave,
}: RecipeImportSheetProps) {
  const [mode, setMode] = useState<"url" | "text" | "manual" | "photo">(initialMode);
  const [step, setStep] = useState<"input" | "review">("input");

  // Import inputs
  const [photo, setPhoto] = useState<File | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [importBanner, setImportBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Structured recipe fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [customCategory, setCustomCategory] = useState("");
  const [servings, setServings] = useState("2");
  const [prepMinutes, setPrepMinutes] = useState("");
  const [cookMinutes, setCookMinutes] = useState("");
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [newIngredientLine, setNewIngredientLine] = useState("");
  const [instructionsText, setInstructionsText] = useState("");
  const [sourceType, setSourceType] = useState<RecipeSourceType>("manual");
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [addToWeeklyPlan, setAddToWeeklyPlan] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setImportBanner(null);

    if (editingRecipe) {
      setMode("manual");
      setStep("review");
      setTitle(editingRecipe.title);
      setDescription(editingRecipe.description ?? "");
      setCategories(editingRecipe.categories);
      setServings(String(editingRecipe.servings || 2));
      setPrepMinutes(editingRecipe.prepMinutes !== null ? String(editingRecipe.prepMinutes) : "");
      setCookMinutes(editingRecipe.cookMinutes !== null ? String(editingRecipe.cookMinutes) : "");
      setIngredients(editingRecipe.ingredients);
      setInstructionsText(editingRecipe.instructions.join("\n"));
      setSourceType(editingRecipe.sourceType);
      setSourceUrl(editingRecipe.sourceUrl);
      setSourceName(editingRecipe.sourceName);
      setNotes(editingRecipe.notes ?? "");
      setAddToWeeklyPlan(false);
      return;
    }

    setMode(initialMode);
    setStep(initialMode === "manual" ? "review" : "input");
    setPhoto(null);
    setUrlInput("");
    setTextInput("");
    setTitle("");
    setDescription("");
    setCategories([]);
    setCustomCategory("");
    setServings("2");
    setPrepMinutes("");
    setCookMinutes("");
    setIngredients([]);
    setNewIngredientLine("");
    setInstructionsText("");
    setSourceType("manual");
    setSourceUrl(null);
    setSourceName(null);
    setNotes("");
    setAddToWeeklyPlan(false);
  }, [open, initialMode, editingRecipe]);

  if (!open) return null;

  const suggestedCategories = Array.from(
    new Set([...preferredStores, ...existingCategories, ...DEFAULT_RECIPE_CATEGORIES])
  );

  function applyDraft(draft: CreateRecipeInput) {
    setTitle(draft.title || "");
    setDescription(draft.description ?? "");
    setCategories(draft.categories ?? []);
    setServings(String(draft.servings || 2));
    setPrepMinutes(draft.prepMinutes !== null && draft.prepMinutes !== undefined ? String(draft.prepMinutes) : "");
    setCookMinutes(draft.cookMinutes !== null && draft.cookMinutes !== undefined ? String(draft.cookMinutes) : "");
    setIngredients(draft.ingredients ?? []);
    setInstructionsText((draft.instructions ?? []).join("\n"));
    setSourceType(draft.sourceType ?? "manual");
    setSourceUrl(draft.sourceUrl ?? null);
    setSourceName(draft.sourceName ?? null);
    setNotes(draft.notes ?? "");
    setStep("review");
  }

  async function handleRunImport() {
    setError(null);
    setImporting(true);
    try {
      const payload =
        mode === "url"
          ? { mode: "url", url: urlInput.trim() }
          : { mode: "text", text: textInput.trim() };

      const form = new FormData();
      if (mode === "photo") {
        if (!photo || photo.size > 10 * 1024 * 1024) throw new Error("Choose a recipe photo up to 10 MB.");
        form.append("image", photo);
      }
      const res = await fetch("/api/recipes/import", {
        method: "POST",
        headers: mode === "photo" ? undefined : { "Content-Type": "application/json" },
        body: mode === "photo" ? form : JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        draft?: CreateRecipeInput;
        method?: string;
        error?: string;
      };
      if (!res.ok || !data.draft) {
        throw new Error(data.error || "Could not import recipe");
      }

      const methodLabel =
        data.method === "jsonld"
          ? "Extracted from structured recipe metadata"
          : data.method === "gemini"
          ? "Parsed with Gemini AI"
          : "Parsed with built-in recipe reader";
      setImportBanner(`${methodLabel} — review & categorize before saving.`);
      applyDraft(data.draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import recipe");
    } finally {
      setImporting(false);
    }
  }

  function toggleCategory(cat: string) {
    setCategories((prev) =>
      prev.some((c) => c.toLowerCase() === cat.toLowerCase())
        ? prev.filter((c) => c.toLowerCase() !== cat.toLowerCase())
        : [...prev, cat]
    );
  }

  function addCustomCategory() {
    const trimmed = customCategory.trim();
    if (!trimmed) return;
    if (!categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setCategories((prev) => [...prev, trimmed]);
    }
    setCustomCategory("");
  }

  function handleAddIngredient() {
    const trimmed = newIngredientLine.trim();
    if (!trimmed) return;
    const parsed = parseIngredientLine(trimmed);
    setIngredients((prev) => [...prev, parsed]);
    setNewIngredientLine("");
  }

  function handleUpdateIngredientText(index: number, value: string) {
    setIngredients((prev) =>
      prev.map((item, idx) => (idx === index ? parseIngredientLine(value) : item))
    );
  }

  function handleRemoveIngredient(index: number) {
    setIngredients((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError("Please enter a recipe title.");
      return;
    }

    // If the user typed an ingredient in the quick-add input without pressing +, include it automatically
    const finalIngredients = [...ingredients];
    if (newIngredientLine.trim()) {
      finalIngredients.push(parseIngredientLine(newIngredientLine.trim()));
    }

    const instructions = instructionsText
      .split(/\r?\n/)
      .map((line) => line.replace(/^\d+[.)]\s*/, "").trim())
      .filter(Boolean);

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          title: title.trim(),
          description: description.trim() || null,
          categories,
          servings: Math.max(1, Number.parseInt(servings, 10) || 2),
          prepMinutes: prepMinutes.trim() ? Math.max(0, Number.parseInt(prepMinutes, 10) || 0) : null,
          cookMinutes: cookMinutes.trim() ? Math.max(0, Number.parseInt(cookMinutes, 10) || 0) : null,
          ingredients: finalIngredients,
          instructions,
          sourceType,
          sourceUrl,
          sourceName,
          notes: notes.trim() || null,
        },
        { editingId: editingRecipe?.id, addToWeeklyPlan }
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save recipe");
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
          <h2 className="text-base font-bold text-stone-900">
            {editingRecipe
              ? "Edit Recipe"
              : step === "review" && mode !== "manual"
              ? "Review Imported Recipe"
              : "Add or Import Recipe"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher (only when creating a new recipe) */}
        {!editingRecipe && (
          <div className="border-b border-stone-200/80 bg-white px-5 pb-3">
            <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("url");
                  setStep("input");
                  setError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  mode === "url"
                    ? "bg-white text-[#1B4332] shadow-xs"
                    : "text-stone-500 hover:text-stone-700"
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Web Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("text");
                  setStep("input");
                  setError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  mode === "text"
                    ? "bg-white text-[#1B4332] shadow-xs"
                    : "text-stone-500 hover:text-stone-700"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Paste Text
              </button>
              <button type="button" onClick={() => { setMode("photo"); setStep("input"); setError(null); }}
                className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold ${mode === "photo" ? "bg-white text-[#1B4332]" : "text-stone-500"}`}>
                <Camera className="h-3.5 w-3.5" /> Photo
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("manual");
                  setStep("review");
                  setError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                  mode === "manual"
                    ? "bg-white text-[#1B4332] shadow-xs"
                    : "text-stone-500 hover:text-stone-700"
                }`}
              >
                <PenLine className="h-3.5 w-3.5" />
                Manual
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {step === "input" && mode === "photo" && (
            <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 text-sm">
              <p>Take a photo or select a recipe image (JPEG, PNG or WebP, up to 10 MB).</p>
              {(["Take photo", "Choose image"] as const).map(label => (
                <label key={label} className="inline-block cursor-pointer rounded-xl border px-3 py-2 focus-within:ring-2">
                  {label}
                  <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp"
                    capture={label === "Take photo" ? "environment" : undefined}
                    onChange={e => { setPhoto(e.target.files?.[0] ?? null); setError(null); }} />
                </label>
              ))}
              {photo && <p>{photo.name}</p>}
              <p className="text-xs text-stone-500">Extracting sends this image to Gemini. Review the recipe before saving.</p>
              <button type="button" disabled={importing || !photo} onClick={handleRunImport}
                className="w-full rounded-xl bg-[#1B4332] py-3 font-semibold text-white disabled:opacity-50">
                {importing ? "Reading photo…" : "Extract recipe"}
              </button>
            </div>
          )}

          {step === "input" && mode === "url" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
                <label className="block text-xs font-semibold text-stone-700">
                  Recipe Web Link
                </label>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Paste any recipe URL (NYT Cooking, Serious Eats, Allrecipes, food blogs, etc.).
                </p>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.example.com/recipes/..."
                  className="mt-2.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={importing || !urlInput.trim()}
                  onClick={handleRunImport}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Extracting recipe...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Import Recipe from Link
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === "input" && mode === "text" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
                <label className="block text-xs font-semibold text-stone-700">
                  Paste Recipe Text
                </label>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Paste anything from Notes, Gemini, Claude, Instagram captions, or a website —
                  we&apos;ll structure the ingredients and steps automatically.
                </p>
                <textarea
                  rows={8}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={"Honey Garlic Salmon Bowls\nServings: 2\n\nIngredients:\n- 2 salmon fillets\n- 1 cup jasmine rice\n...\n\nInstructions:\n1. Preheat oven to 400F..."}
                  className="mt-2.5 w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  disabled={importing || !textInput.trim()}
                  onClick={handleRunImport}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Parsing recipe...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Parse Recipe Text
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === "review" && (
            <form id="recipe-review-form" onSubmit={handleSubmit} className="space-y-4">
              {importBanner && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                  {importBanner}
                </div>
              )}

              {/* Core Info */}
              <div className="space-y-3 rounded-2xl border border-stone-200/80 bg-white p-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Title *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Trader Joe's Mandarin Chicken Stir-Fry"
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700">
                    Short Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Quick summary (optional)"
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600">
                      Servings
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={servings}
                      onChange={(e) => setServings(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600">
                      Prep (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={prepMinutes}
                      onChange={(e) => setPrepMinutes(e.target.value)}
                      placeholder="10"
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600">
                      Cook (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cookMinutes}
                      onChange={(e) => setCookMinutes(e.target.value)}
                      placeholder="20"
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Categories */}
              <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
                <label className="block text-xs font-semibold text-stone-700">Categories</label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {suggestedCategories.map((cat) => {
                    const active = categories.some((c) => c.toLowerCase() === cat.toLowerCase());
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(cat)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "bg-[#1B4332] text-white"
                            : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                  {categories
                    .filter(
                      (c) => !suggestedCategories.some((s) => s.toLowerCase() === c.toLowerCase())
                    )
                    .map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => toggleCategory(cat)}
                        className="rounded-full bg-[#1B4332] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        {cat} ×
                      </button>
                    ))}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input
                    type="text"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomCategory();
                      }
                    }}
                    placeholder="Add custom category..."
                    className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addCustomCategory}
                    className="rounded-xl border border-stone-200 bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-200"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Ingredients */}
              <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
                <label className="block text-xs font-semibold text-stone-700">
                  Ingredients ({ingredients.length})
                </label>
                <div className="mt-2 space-y-1.5">
                  {ingredients.map((ing, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={ing.rawText}
                        onChange={(e) => handleUpdateIngredientText(idx, e.target.value)}
                        className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-800 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveIngredient(idx)}
                        aria-label="Remove ingredient"
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input
                    type="text"
                    value={newIngredientLine}
                    onChange={(e) => setNewIngredientLine(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddIngredient();
                      }
                    }}
                    placeholder="e.g. 2 cups baby spinach, chopped"
                    className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddIngredient}
                    className="inline-flex items-center gap-1 rounded-xl bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </div>

              {/* Instructions */}
              <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
                <label className="block text-xs font-semibold text-stone-700">
                  Instructions (one step per line)
                </label>
                <textarea
                  rows={5}
                  value={instructionsText}
                  onChange={(e) => setInstructionsText(e.target.value)}
                  placeholder={"Heat olive oil in a large skillet...\nAdd chicken and sear 5 minutes..."}
                  className="mt-2 w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs leading-relaxed text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Notes */}
              <div className="rounded-2xl border border-stone-200/80 bg-white p-4">
                <label className="block text-xs font-semibold text-stone-700">
                  Personal Notes (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Great with TJ's garlic naan on the side"
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 focus:border-[#1B4332] focus:bg-white focus:outline-none"
                />
              </div>

              {!editingRecipe && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-stone-200/80 bg-white px-4 py-3 text-xs font-semibold text-stone-700">
                  <input
                    type="checkbox"
                    checked={addToWeeklyPlan}
                    onChange={(e) => setAddToWeeklyPlan(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#1B4332]"
                  />
                  Also add to This Week&apos;s Plan &amp; Grocery List
                </label>
              )}
            </form>
          )}
        </div>

        {/* Footer when on review step */}
        {step === "review" && (
          <div className="border-t border-stone-200/80 bg-white px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
            <button
              type="submit"
              form="recipe-review-form"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white shadow-xs hover:bg-[#143326] disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : editingRecipe ? (
                "Save Changes"
              ) : (
                "Save to Recipe Book"
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
