"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Loader2, UtensilsCrossed } from "lucide-react";

function LoginFormInner({ inviteRequired }: { inviteRequired: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") ?? "/";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    if (mode === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (mode === "signup" && inviteRequired && !inviteCode.trim()) {
      setError("Please enter your invite code.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const payload =
        mode === "signup"
          ? { email: email.trim(), password, inviteCode: inviteCode.trim() }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }

      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-5">
      {/* Sign In / Create Account segmented toggle */}
      <div className="grid grid-cols-2 rounded-2xl bg-stone-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("signin");
            setError(null);
          }}
          className={`rounded-xl py-2 text-xs font-semibold transition ${
            mode === "signin"
              ? "bg-white text-stone-900 shadow-xs"
              : "text-stone-500 hover:text-stone-800"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("signup");
            setError(null);
          }}
          className={`rounded-xl py-2 text-xs font-semibold transition ${
            mode === "signup"
              ? "bg-white text-stone-900 shadow-xs"
              : "text-stone-500 hover:text-stone-800"
          }`}
        >
          Create Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
        <div>
          <label htmlFor="auth-email" className="mb-1.5 block text-xs font-semibold text-stone-700">
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus:outline-none sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="mb-1.5 block text-xs font-semibold text-stone-700"
          >
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
            className="w-full rounded-2xl border border-stone-300 bg-white px-4 py-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus:outline-none sm:text-sm"
          />
        </div>

        {mode === "signup" && inviteRequired && (
          <div>
            <label
              htmlFor="auth-invite"
              className="mb-1.5 block text-xs font-semibold text-stone-700"
            >
              Invite Code
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                id="auth-invite"
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Enter invite code"
                className="w-full rounded-2xl border border-stone-300 bg-white py-3 pr-4 pl-10 text-base uppercase tracking-wider text-stone-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 focus:outline-none sm:text-sm"
              />
            </div>
          </div>
        )}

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
          {submitting
            ? mode === "signup"
              ? "Creating your pantry..."
              : "Signing in..."
            : mode === "signup"
            ? "Create Account"
            : "Sign In"}
        </button>

        <p className="text-center text-[11px] text-stone-400">
          Each account gets its own private pantry and stays signed in automatically.
        </p>
      </form>
    </div>
  );
}

export function LoginForm({ inviteRequired }: { inviteRequired: boolean }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#FAF9F6] px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-sm rounded-3xl border border-stone-200/80 bg-white p-6 shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-white">
          <UtensilsCrossed className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-center text-xl font-bold tracking-tight text-stone-900">
          Digital Pantry
        </h1>
        <p className="mt-1 text-center text-xs text-stone-500">
          Track your pantry, fridge, and freezer with smart expirations.
        </p>

        <Suspense fallback={<div className="mt-6 h-40 animate-pulse rounded-2xl bg-stone-100" />}>
          <LoginFormInner inviteRequired={inviteRequired} />
        </Suspense>
      </div>
    </main>
  );
}
