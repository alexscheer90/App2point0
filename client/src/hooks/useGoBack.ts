import { useCallback } from "react";
import { useLocation } from "wouter";

/**
 * Track how many in-app history entries sit behind the current screen.
 *
 * The browser's `history.length` includes external pages visited before the
 * app opened, so a shared link opened directly can report length 2 while the
 * app has no page behind it. This counter is stored in each history entry's
 * state. A back arrow at depth 0 goes to the parent screen with replace instead
 * of leaving the app.
 */
let appHistoryDepth = 0;
let depthInitialized = false;

export function syncAppHistoryDepth(): void {
  if (typeof window === "undefined") return;
  const state = (window.history.state ?? null) as Record<string, unknown> | null;
  if (state && typeof state.__mactionDepth === "number") {
    appHistoryDepth = state.__mactionDepth;
    depthInitialized = true;
    return;
  }
  const next = depthInitialized ? appHistoryDepth + 1 : 0;
  appHistoryDepth = next;
  depthInitialized = true;
  try {
    window.history.replaceState({ ...(state ?? {}), __mactionDepth: next }, "");
  } catch {
    // If the state cannot be written, back still falls back safely.
  }
}

export function getAppHistoryDepth(): number {
  return appHistoryDepth;
}

/**
 * Return to the previous in-app page, or go to a parent page when there is
 * no usable in-app history. The header arrow and the page-level Back control
 * share this rule.
 */
export function useGoBack(fallback = "/") {
  const [, setLocation] = useLocation();

  return useCallback(() => {
    if (appHistoryDepth > 0 && window.history.length > 1) {
      window.history.back();
      return;
    }
    appHistoryDepth = 0;
    setLocation(fallback, { replace: true });
    try {
      window.history.replaceState(
        { ...(window.history.state ?? {}), __mactionDepth: 0 },
        "",
      );
    } catch {
      // The navigation already happened; ignore state failures.
    }
  }, [fallback, setLocation]);
}
