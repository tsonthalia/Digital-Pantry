"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, Loader2 } from "lucide-react";

function UnlockForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") ?? "/";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) {
      setError("Enter your pantry password.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Incorrect password.");
        return;
      }
      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Could not connect. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
      <div>
        <label htmlFor="pantry-password" className="mb-1.5 block text-xs font-semibold text-stone-700">
          Password
        </label>
        <input
          id="pantry-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your pantry password"
          className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus:outline-none sm:text-sm"
        />
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#143326] active:scale-[0.99] disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {submitting ? "Unlocking..." : "Unlock Pantry"}
      </button>

      <p className="text-center text-[11px] text-stone-400">
        Stays unlocked on this device for 90 days.
      </p>
    </form>
  );
}

export default function UnlockPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#FAF9F6] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm rounded-3xl border border-stone-200/80 bg-white p-6 shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-white">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-center text-xl font-bold tracking-tight text-stone-900">
          Digital Pantry
        </h1>
        <p className="mt-1 text-center text-xs text-stone-500">
          Private pantry tracker — enter your password to continue.
        </p>

        <Suspense fallback={<div className="mt-6 h-32 animate-pulse rounded-2xl bg-stone-100" />}>
          <UnlockForm />
        </Suspense>
      </div>
    </main>
  );
}
