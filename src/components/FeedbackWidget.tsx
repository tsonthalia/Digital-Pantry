"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { FeedbackCategory, FeedbackPageContext } from "@/lib/feedback";
import { useFeedbackCollector } from "./FeedbackContext";

const HIDDEN_ROUTES = new Set(["/login", "/unlock"]);
const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

interface FeedbackStatus {
  configured: boolean;
  screenshotsSupported: boolean;
}

interface CreatedIssueResponse {
  issue: {
    number: number;
    url: string;
    title: string;
    labels: string[];
  };
  screenshotUploaded: boolean;
  warning?: string;
}

const CATEGORY_OPTIONS: Array<{
  id: FeedbackCategory;
  label: string;
  placeholder: string;
  icon: typeof Bug;
}> = [
  {
    id: "bug",
    label: "Bug",
    placeholder: "What happened, and what did you expect instead?",
    icon: Bug,
  },
  {
    id: "feature",
    label: "Feature",
    placeholder: "Describe the feature or workflow you'd like to see...",
    icon: Sparkles,
  },
  {
    id: "ux",
    label: "UX / Polish",
    placeholder: "What felt clunky, confusing, or could look/feel better?",
    icon: SlidersHorizontal,
  },
];

async function compressScreenshot(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.size < 450 * 1024) {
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
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85)
    );
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, "") || "screenshot";
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatContextSummary(context: FeedbackPageContext | null): string {
  if (!context) return "Current page";
  const parts: string[] = [];
  if (context.pathname) parts.push(context.pathname);
  const pantryState = context.appState?.pantry as Record<string, unknown> | undefined;
  if (pantryState?.activeTab) {
    parts.push(`${String(pantryState.activeTab)} tab`);
  }
  if (pantryState?.openSheet && pantryState.openSheet !== "none") {
    parts.push(String(pantryState.openSheet));
  }
  if (context.viewport) {
    parts.push(`${context.viewport.width}×${context.viewport.height}`);
  }
  if (context.displayMode === "standalone") {
    parts.push("PWA");
  }
  if (context.recentErrors && context.recentErrors.length > 0) {
    parts.push(
      `${context.recentErrors.length} ${context.recentErrors.length === 1 ? "error" : "errors"}`
    );
  }
  return parts.join(" · ") || "Current page";
}

export function FeedbackWidget() {
  const pathname = usePathname();
  const { captureContext } = useFeedbackCollector();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<FeedbackStatus | null>(null);
  const [capturedContext, setCapturedContext] = useState<FeedbackPageContext | null>(null);

  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [includeContext, setIncludeContext] = useState(true);
  const [showContextDetails, setShowContextDetails] = useState(false);

  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreatedIssueResponse | null>(null);

  const isHiddenRoute = pathname ? HIDDEN_ROUTES.has(pathname) : false;

  useEffect(() => {
    return () => {
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
      }
    };
  }, [screenshotPreview]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting]);

  if (isHiddenRoute) {
    return null;
  }

  function clearScreenshot() {
    if (screenshotPreview) {
      URL.revokeObjectURL(screenshotPreview);
    }
    setScreenshotFile(null);
    setScreenshotPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function resetFormForAnother() {
    setTitle("");
    setMessage("");
    setError(null);
    setResult(null);
    setShowContextDetails(false);
    clearScreenshot();
    setCapturedContext(captureContext(true));
  }

  async function handleOpen() {
    setCapturedContext(captureContext(true));
    setError(null);
    setResult(null);
    setOpen(true);

    if (status === null) {
      try {
        const res = await fetch("/api/feedback", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as FeedbackStatus;
          setStatus(data);
        }
      } catch {
        // Non-blocking status check
      }
    }
  }

  async function attachImageFile(rawFile: File) {
    if (!rawFile.type.startsWith("image/")) {
      setError("Please choose an image file (PNG, JPEG, WebP, or GIF).");
      return;
    }

    setError(null);
    const processed = await compressScreenshot(rawFile);
    if (processed.size > MAX_SCREENSHOT_BYTES) {
      setError("Screenshot is larger than 5 MB even after compression. Try a smaller image.");
      return;
    }

    if (screenshotPreview) {
      URL.revokeObjectURL(screenshotPreview);
    }
    setScreenshotFile(processed);
    setScreenshotPreview(URL.createObjectURL(processed));
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void attachImageFile(file);
          break;
        }
      }
    }
  }

  async function handleSubmit(e?: FormEvent) {
    if (e) e.preventDefault();
    const trimmedMessage = message.trim();
    if (!trimmedMessage || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const contextPayload = includeContext
        ? capturedContext ?? captureContext(true)
        : {
            url: capturedContext?.url ?? captureContext(false).url,
            pathname: capturedContext?.pathname ?? captureContext(false).pathname,
            capturedAt: capturedContext?.capturedAt ?? new Date().toISOString(),
          };

      const formData = new FormData();
      formData.append("category", category);
      formData.append("title", title.trim());
      formData.append("message", trimmedMessage);
      formData.append("context", JSON.stringify(contextPayload));
      if (screenshotFile) {
        formData.append("screenshot", screenshotFile);
      }

      const res = await fetch("/api/feedback", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json().catch(() => ({}))) as Partial<CreatedIssueResponse> & {
        error?: string;
      };

      if (!res.ok || !data.issue) {
        throw new Error(data.error || "Failed to create GitHub issue.");
      }

      setResult({
        issue: data.issue,
        screenshotUploaded: Boolean(data.screenshotUploaded),
        warning: data.warning,
      });
      setTitle("");
      setMessage("");
      clearScreenshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit feedback.");
    } finally {
      setSubmitting(false);
    }
  }

  const activeCategoryConfig =
    CATEGORY_OPTIONS.find((opt) => opt.id === category) ?? CATEGORY_OPTIONS[0];

  return (
    <>
      {/* Subtle floating pill trigger — stays above bottom sheets & modals */}
      {!open && (
        <button
          type="button"
          onClick={() => void handleOpen()}
          aria-label="Send feedback"
          className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] inline-flex items-center gap-1.5 rounded-full border border-stone-200/90 bg-white/95 px-3 py-2 text-xs font-semibold text-stone-700 shadow-md shadow-stone-900/10 backdrop-blur-md transition hover:border-emerald-300 hover:bg-emerald-50/95 hover:text-[#1B4332] active:scale-95"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-[#1B4332]" />
          <span>Feedback</span>
        </button>
      )}

      {/* Feedback Bottom Sheet / Modal */}
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-stone-950/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-sheet-title"
            className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[#FAF9F6] shadow-2xl sm:rounded-3xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-stone-200/80 px-5 py-4">
              <div>
                <h2 id="feedback-sheet-title" className="text-base font-bold text-stone-900">
                  Send Feedback
                </h2>
                <p className="text-xs text-stone-500">
                  Creates a GitHub issue with this page&apos;s context
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!submitting) setOpen(false);
                }}
                aria-label="Close feedback sheet"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-200/70 text-stone-600 transition hover:bg-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {result ? (
                <div className="space-y-4 py-2 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-[#1B4332]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                      Issue #{result.issue.number} Created
                    </p>
                    <h3 className="mt-1 text-base font-bold text-stone-900">
                      {result.issue.title}
                    </h3>
                    {result.issue.labels.length > 0 && (
                      <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                        {result.issue.labels.map((label) => (
                          <span
                            key={label}
                            className="rounded-full bg-stone-200/70 px-2.5 py-0.5 text-[11px] font-medium text-stone-700"
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {result.warning && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-left text-xs text-amber-900">
                      {result.warning}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                    <a
                      href={result.issue.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#1B4332] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#143326]"
                    >
                      <span>Open on GitHub</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={resetFormForAnother}
                      className="inline-flex items-center justify-center rounded-2xl border border-stone-200 bg-white px-4 py-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-50"
                    >
                      Send another
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center justify-center rounded-2xl border border-stone-200 bg-stone-100 px-4 py-3 text-xs font-semibold text-stone-700 transition hover:bg-stone-200"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form id="feedback-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                  {status && !status.configured && (
                    <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-950">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold">GitHub integration not configured yet</p>
                        <p className="mt-0.5 leading-relaxed text-amber-900/90">
                          Add <code className="font-mono font-semibold">GITHUB_TOKEN</code> and{" "}
                          <code className="font-mono font-semibold">GITHUB_REPO</code> to your
                          environment variables to create issues from here.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Category pills */}
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-stone-700">
                      Type
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {CATEGORY_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const selected = category === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCategory(opt.id)}
                            className={`flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs font-semibold transition ${
                              selected
                                ? "border-[#1B4332] bg-[#1B4332] text-white shadow-xs"
                                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Message */}
                  <div>
                    <label
                      htmlFor="feedback-message"
                      className="mb-1.5 block text-xs font-semibold text-stone-700"
                    >
                      Details
                    </label>
                    <textarea
                      id="feedback-message"
                      ref={textareaRef}
                      rows={4}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      onPaste={handlePaste}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                          void handleSubmit();
                        }
                      }}
                      placeholder={activeCategoryConfig.placeholder}
                      className="w-full resize-none rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:ring-2 focus:ring-[#1B4332]/15 focus:outline-none sm:text-sm"
                    />
                  </div>

                  {/* Optional title */}
                  <div>
                    <label
                      htmlFor="feedback-title"
                      className="mb-1.5 block text-xs font-semibold text-stone-700"
                    >
                      Short title <span className="font-normal text-stone-400">(optional)</span>
                    </label>
                    <input
                      id="feedback-title"
                      type="text"
                      maxLength={160}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Auto-generated from your message if left blank"
                      className="w-full rounded-2xl border border-stone-200 bg-white px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-400 focus:border-[#1B4332] focus:ring-2 focus:ring-[#1B4332]/15 focus:outline-none sm:text-sm"
                    />
                  </div>

                  {/* Optional Screenshot */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs font-semibold text-stone-700">
                        Screenshot <span className="font-normal text-stone-400">(optional)</span>
                      </label>
                      <span className="text-[11px] text-stone-400">Attach or paste image</span>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void attachImageFile(file);
                        }
                      }}
                    />

                    {screenshotPreview && screenshotFile ? (
                      <div className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white p-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={screenshotPreview}
                          alt="Attached screenshot preview"
                          className="h-14 w-14 shrink-0 rounded-xl border border-stone-200 object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-stone-800">
                            {screenshotFile.name}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {formatFileSize(screenshotFile.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={clearScreenshot}
                          aria-label="Remove screenshot"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-white/80 px-3.5 py-3 text-xs font-semibold text-stone-600 transition hover:border-emerald-400 hover:bg-emerald-50/40 hover:text-[#1B4332]"
                      >
                        <ImagePlus className="h-4 w-4" />
                        <span>Attach screenshot</span>
                      </button>
                    )}

                    {status && !status.screenshotsSupported && (
                      <p className="mt-1.5 text-[11px] text-stone-500">
                        Note: Screenshot uploads require Supabase Storage (active in cloud mode) or{" "}
                        <code className="font-mono">GITHUB_FEEDBACK_ASSETS_BRANCH</code>.
                      </p>
                    )}
                  </div>

                  {/* Auto-captured context */}
                  <div className="rounded-2xl border border-stone-200/90 bg-white px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-700">
                        <input
                          type="checkbox"
                          checked={includeContext}
                          onChange={(e) => setIncludeContext(e.target.checked)}
                          className="h-4 w-4 rounded border-stone-300 accent-[#1B4332]"
                        />
                        <span>Include page &amp; app state</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowContextDetails((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 hover:text-stone-800"
                      >
                        <span>{showContextDetails ? "Hide" : "Inspect"}</span>
                        {showContextDetails ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-stone-500">
                      {formatContextSummary(capturedContext)}
                    </p>
                    {showContextDetails && capturedContext && (
                      <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-stone-900 p-2.5 text-[10px] leading-relaxed text-stone-200">
                        {JSON.stringify(capturedContext, null, 2)}
                      </pre>
                    )}
                  </div>

                  {error && (
                    <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Footer */}
            {!result && (
              <div className="border-t border-stone-200/80 bg-[#FAF9F6] px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="submit"
                  form="feedback-form"
                  disabled={submitting || !message.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#143326] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Creating GitHub Issue...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>Submit Feedback</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
