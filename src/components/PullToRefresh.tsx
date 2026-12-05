"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

const PULL_THRESHOLD = 56;
const MAX_PULL = 92;
const REFRESHING_HEIGHT = 52;
const DEADZONE = 8;

function isScrolledToTop(target: EventTarget | null): boolean {
  if (typeof window === "undefined") return false;
  if (window.scrollY > 0 || document.documentElement.scrollTop > 0) {
    return false;
  }

  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollableY =
      (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
    if (isScrollableY && el.scrollTop > 0) {
      return false;
    }
    el = el.parentElement;
  }
  return true;
}

interface UsePullToRefreshOptions {
  onRefresh: () => Promise<void>;
  disabled?: boolean;
}

export interface PullToRefreshState {
  pullDistance: number;
  isPulling: boolean;
  isRefreshing: boolean;
  isReady: boolean;
}

export function usePullToRefresh({
  onRefresh,
  disabled = false,
}: UsePullToRefreshOptions): PullToRefreshState {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const stateRef = useRef({
    phase: "idle" as "idle" | "pending" | "pulling",
    startX: 0,
    startY: 0,
    distance: 0,
    crossedThreshold: false,
    refreshing: false,
  });

  useEffect(() => {
    stateRef.current.refreshing = isRefreshing;
  }, [isRefreshing]);

  useEffect(() => {
    if (disabled) {
      stateRef.current.phase = "idle";
      stateRef.current.distance = 0;
      setIsPulling(false);
      if (!stateRef.current.refreshing) {
        setPullDistance(0);
      }
      return;
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (stateRef.current.refreshing || e.touches.length !== 1) return;
      if (
        e.target instanceof HTMLElement &&
        e.target === document.activeElement &&
        (e.target.tagName === "INPUT" ||
          e.target.tagName === "TEXTAREA" ||
          e.target.tagName === "SELECT")
      ) {
        return;
      }
      if (!isScrolledToTop(e.target)) return;

      const touch = e.touches[0];
      stateRef.current.phase = "pending";
      stateRef.current.startX = touch.clientX;
      stateRef.current.startY = touch.clientY;
      stateRef.current.distance = 0;
      stateRef.current.crossedThreshold = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      const s = stateRef.current;
      if (s.phase === "idle" || s.refreshing) return;

      if (e.touches.length !== 1) {
        s.phase = "idle";
        s.distance = 0;
        setIsPulling(false);
        setPullDistance(0);
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - s.startX;
      const dy = touch.clientY - s.startY;

      if (s.phase === "pending") {
        // Horizontal swipe (e.g. filter pills) -> let browser handle it
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
          s.phase = "idle";
          return;
        }
        // Upward drag -> normal scrolling
        if (dy < -6) {
          s.phase = "idle";
          return;
        }
        // Downward pull past deadzone while at scroll top -> engage pull-to-refresh
        if (dy > DEADZONE) {
          if (window.scrollY > 0 || document.documentElement.scrollTop > 0) {
            s.phase = "idle";
            return;
          }
          s.phase = "pulling";
          setIsPulling(true);
        } else {
          return;
        }
      }

      if (s.phase === "pulling") {
        if (dy <= DEADZONE) {
          s.distance = 0;
          setPullDistance(0);
          return;
        }

        e.preventDefault();
        const effectiveDy = dy - DEADZONE;
        const damped = Math.round(MAX_PULL * (1 - Math.exp(-effectiveDy / 125)));
        s.distance = damped;
        setPullDistance(damped);

        if (damped >= PULL_THRESHOLD && !s.crossedThreshold) {
          s.crossedThreshold = true;
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            try {
              navigator.vibrate(10);
            } catch {
              // ignore unsupported vibrate calls
            }
          }
        } else if (damped < PULL_THRESHOLD && s.crossedThreshold) {
          s.crossedThreshold = false;
        }
      }
    };

    const finishGesture = () => {
      const s = stateRef.current;
      if (s.phase !== "pulling") {
        s.phase = "idle";
        return;
      }

      const shouldRefresh = s.distance >= PULL_THRESHOLD && !s.refreshing;
      s.phase = "idle";
      s.distance = 0;
      s.crossedThreshold = false;
      setIsPulling(false);

      if (shouldRefresh) {
        s.refreshing = true;
        setIsRefreshing(true);
        setPullDistance(REFRESHING_HEIGHT);

        const startedAt = Date.now();
        Promise.resolve(onRefreshRef.current())
          .catch(() => {
            // error handling lives inside onRefresh
          })
          .finally(() => {
            const elapsed = Date.now() - startedAt;
            const remaining = Math.max(0, 350 - elapsed);
            window.setTimeout(() => {
              stateRef.current.refreshing = false;
              setIsRefreshing(false);
              setPullDistance(0);
            }, remaining);
          });
      } else {
        setPullDistance(0);
      }
    };

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", finishGesture, { passive: true });
    window.addEventListener("touchcancel", finishGesture, { passive: true });

    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", finishGesture);
      window.removeEventListener("touchcancel", finishGesture);
    };
  }, [disabled]);

  return {
    pullDistance,
    isPulling,
    isRefreshing,
    isReady: pullDistance >= PULL_THRESHOLD,
  };
}

export function PullToRefreshIndicator({
  pullDistance,
  isPulling,
  isRefreshing,
  isReady,
}: PullToRefreshState) {
  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);
  const rotation = Math.round(progress * 180);
  const visible = pullDistance > 0 || isRefreshing;

  return (
    <div
      aria-live="polite"
      style={{ height: `${pullDistance}px` }}
      className={`flex items-center justify-center overflow-hidden ${
        isPulling ? "transition-none" : "transition-[height] duration-200 ease-out"
      }`}
    >
      <div
        style={{
          opacity: isRefreshing ? 1 : Math.min(1, progress * 1.25),
          transform: `scale(${isRefreshing ? 1 : 0.85 + 0.15 * progress})`,
        }}
        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-colors ${
          isRefreshing || isReady
            ? "border-emerald-200 bg-emerald-50 text-[#1B4332]"
            : "border-stone-200/80 bg-white text-stone-500"
        } ${visible ? "" : "pointer-events-none opacity-0"}`}
      >
        <RefreshCw
          style={isRefreshing ? undefined : { transform: `rotate(${rotation}deg)` }}
          className={`h-3.5 w-3.5 shrink-0 ${isRefreshing ? "animate-spin" : ""}`}
        />
        <span>
          {isRefreshing
            ? "Refreshing…"
            : isReady
            ? "Release to refresh"
            : "Pull to refresh"}
        </span>
      </div>
    </div>
  );
}
