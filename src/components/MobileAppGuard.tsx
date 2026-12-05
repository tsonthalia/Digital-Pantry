"use client";

import { useEffect } from "react";

/**
 * Prevents accidental pinch-zoom gestures on iOS Safari / Home Screen PWAs,
 * where viewport `user-scalable=no` alone is ignored by WebKit.
 */
export function MobileAppGuard() {
  useEffect(() => {
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    document.addEventListener("gesturestart", preventGesture, { passive: false });
    document.addEventListener("gesturechange", preventGesture, { passive: false });
    document.addEventListener("gestureend", preventGesture, { passive: false });

    return () => {
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
      document.removeEventListener("gestureend", preventGesture);
    };
  }, []);

  return null;
}
