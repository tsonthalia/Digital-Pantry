"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import type { FeedbackClientError, FeedbackPageContext } from "@/lib/feedback";

const MAX_CAPTURED_ERRORS = 10;

interface FeedbackContextValue {
  setSectionState: (key: string, data: Record<string, unknown> | null) => void;
  captureContext: (includeAppState?: boolean) => FeedbackPageContext;
}

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

function formatErrorValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message || value.name;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const sectionsRef = useRef<Map<string, Record<string, unknown>>>(new Map());
  const errorsRef = useRef<FeedbackClientError[]>([]);

  const recordError = useCallback((source: FeedbackClientError["source"], rawMessage: string) => {
    const cleaned = rawMessage.replace(/\s+/g, " ").trim();
    if (!cleaned) return;
    const clipped = cleaned.length > 300 ? `${cleaned.slice(0, 297)}...` : cleaned;
    errorsRef.current = [
      ...errorsRef.current.slice(-(MAX_CAPTURED_ERRORS - 1)),
      {
        timestamp: new Date().toISOString(),
        source,
        message: clipped,
      },
    ];
  }, []);

  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const loc = event.filename ? ` (${event.filename.split("/").pop()}:${event.lineno})` : "";
      recordError("error", `${event.message || "Unhandled error"}${loc}`);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      recordError("unhandledrejection", formatErrorValue(event.reason));
    };

    const originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      try {
        const msg = args.map((a) => formatErrorValue(a)).join(" ");
        recordError("console.error", msg);
      } catch {
        // Never break console.error
      }
      originalConsoleError.apply(console, args);
    };

    window.addEventListener("error", handleWindowError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);

    return () => {
      console.error = originalConsoleError;
      window.removeEventListener("error", handleWindowError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, [recordError]);

  const setSectionState = useCallback((key: string, data: Record<string, unknown> | null) => {
    if (!data) {
      sectionsRef.current.delete(key);
    } else {
      sectionsRef.current.set(key, data);
    }
  }, []);

  const captureContext = useCallback((includeAppState = true): FeedbackPageContext => {
    const isStandalone =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(display-mode: standalone)").matches ||
        Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));

    const appState: Record<string, unknown> = {};
    if (includeAppState) {
      sectionsRef.current.forEach((value, key) => {
        appState[key] = value;
      });
    }

    let timezone: string | undefined;
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      timezone = undefined;
    }

    return {
      url: typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/",
      pathname: typeof window !== "undefined" ? window.location.pathname : "/",
      referrer: typeof document !== "undefined" && document.referrer ? document.referrer : undefined,
      pageTitle: typeof document !== "undefined" ? document.title : undefined,
      viewport:
        typeof window !== "undefined"
          ? {
              width: window.innerWidth,
              height: window.innerHeight,
              devicePixelRatio: window.devicePixelRatio || 1,
            }
          : undefined,
      displayMode: isStandalone ? "standalone" : "browser",
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      timezone,
      capturedAt: new Date().toISOString(),
      ...(includeAppState && Object.keys(appState).length > 0 ? { appState } : {}),
      ...(includeAppState && errorsRef.current.length > 0
        ? { recentErrors: [...errorsRef.current] }
        : {}),
    };
  }, []);

  const value = useMemo(
    () => ({ setSectionState, captureContext }),
    [setSectionState, captureContext]
  );

  return <FeedbackContext.Provider value={value}>{children}</FeedbackContext.Provider>;
}

/**
 * Registers live view/UI state from a component so the feedback widget can attach
 * helpful context (active tab, filters, open bottom sheets, etc.) to GitHub issues.
 */
export function useFeedbackContextSnapshot(
  key: string,
  data: Record<string, unknown> | null
) {
  const ctx = useContext(FeedbackContext);
  const serialized = data ? JSON.stringify(data) : "";

  useEffect(() => {
    if (!ctx) return;
    if (!serialized) {
      ctx.setSectionState(key, null);
      return;
    }
    ctx.setSectionState(key, JSON.parse(serialized) as Record<string, unknown>);
  }, [ctx, key, serialized]);

  useEffect(() => {
    if (!ctx) return;
    return () => {
      ctx.setSectionState(key, null);
    };
  }, [ctx, key]);
}

export function useFeedbackCollector() {
  const ctx = useContext(FeedbackContext);
  return {
    captureContext: useCallback(
      (includeAppState = true): FeedbackPageContext => {
        if (ctx) return ctx.captureContext(includeAppState);
        return {
          url: typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/",
          pathname: typeof window !== "undefined" ? window.location.pathname : "/",
          capturedAt: new Date().toISOString(),
        };
      },
      [ctx]
    ),
  };
}
