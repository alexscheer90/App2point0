import { Capacitor } from "@capacitor/core";
import {
  betaDayKey,
  betaFeatureForPath,
  betaNeedsNewSessionDay,
  redactBetaText,
  type BetaPlatform,
  type BetaScreenFeature,
} from "@shared/beta";
import { apiUrl } from "./apiBase";

/**
 * Opt-in beta diagnostics and feedback.
 *
 * Usage and crash reports are off unless the reader turns on
 * "Share anonymous beta diagnostics" in Settings. When on:
 * - a random beta ID is created on this device (not a phone or ad ID),
 * - only a broad screen category, platform and app version are sent,
 * - turning it off deletes the beta ID from this device.
 * Beta feedback is sent only when the reader presses Submit.
 */

import {
  BETA_DIAGNOSTICS_STORAGE_KEY as CONSENT_KEY,
  BETA_INSTALL_ID_STORAGE_KEY as INSTALL_ID_KEY,
} from "./storageKeys";
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

const trackedThisSession = new Set<string>();
let appOpenSent = false;
let activeDay = betaDayKey(new Date());
let inBackground = false;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function currentPlatform(): BetaPlatform {
  const platform = Capacitor.getPlatform();
  if (platform === "ios" || platform === "android" || platform === "web") return platform;
  return "other";
}

function currentScreen(): BetaScreenFeature {
  if (typeof window === "undefined") return "other";
  return betaFeatureForPath(window.location.pathname);
}

function makeInstallId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // Use the fallback below.
  }
  const random = () => Math.random().toString(36).slice(2, 10);
  return `beta-${Date.now().toString(36)}-${random()}-${random()}`;
}

/**
 * Start a new session when a resumed app is on a new UTC day. A reader who
 * leaves the app open overnight then counts as active again the next day, and
 * the screen shown on resume counts for that day too.
 */
function beginNewDayIfNeeded(now = new Date()): boolean {
  if (!betaNeedsNewSessionDay(activeDay, now)) return false;
  activeDay = betaDayKey(now);
  resetSession();
  return true;
}

function resetSession(): void {
  trackedThisSession.clear();
  appOpenSent = false;
}

function post(path: string, body: unknown, keepalive = true): Promise<Response | null> {
  try {
    return fetch(apiUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive,
    }).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

export function getBetaConsent(): boolean {
  return storage()?.getItem(CONSENT_KEY) === "on";
}

function installId(): string | null {
  const store = storage();
  if (!store || store.getItem(CONSENT_KEY) !== "on") return null;
  let id = store.getItem(INSTALL_ID_KEY);
  if (!id) {
    id = makeInstallId();
    store.setItem(INSTALL_ID_KEY, id);
  }
  return id;
}

export function setBetaConsent(enabled: boolean): void {
  const store = storage();
  if (!store) return;
  try {
    if (enabled) {
      store.setItem(CONSENT_KEY, "on");
      installId();
      activeDay = betaDayKey(new Date());
      inBackground = false;
      resetSession();
      trackAppOpen();
      trackFeature(typeof window !== "undefined" ? window.location.pathname : "/");
    } else {
      store.setItem(CONSENT_KEY, "off");
      store.removeItem(INSTALL_ID_KEY);
      inBackground = false;
      resetSession();
    }
  } catch {
    // Storage can be full or blocked; diagnostics simply stay off.
  }
}

/** True only while the document is visible; hidden apps send no new events. */
function isDocumentVisible(): boolean {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

export function trackAppOpen(): void {
  if (!isDocumentVisible()) return;
  beginNewDayIfNeeded();
  const id = installId();
  if (!id || appOpenSent) return;
  appOpenSent = true;
  void post("/api/beta/events", {
    installId: id,
    platform: currentPlatform(),
    appVersion: APP_VERSION,
    event: "app_open",
  });
}

export function trackFeature(pathname: string): void {
  if (!isDocumentVisible()) return;
  if (beginNewDayIfNeeded()) {
    // A route change after midnight should also record the new day's app open.
    trackAppOpen();
  }
  const id = installId();
  if (!id) return;
  const feature = betaFeatureForPath(pathname);
  if (trackedThisSession.has(feature)) return;
  trackedThisSession.add(feature);
  void post("/api/beta/events", {
    installId: id,
    platform: currentPlatform(),
    appVersion: APP_VERSION,
    event: "screen_view",
    feature,
  });
}

/**
 * Track foreground and background transitions. Going to the background marks
 * the session; a genuine return to the foreground starts a fresh session and
 * sends app_open and the current screen category again. Staying visible across
 * midnight UTC also starts a new day's session. Listens for WebView visibility,
 * pause, resume, focus, blur and page events. The once-a-minute check only runs
 * while the document is visible: a hidden or backgrounded app never sends a new
 * session or app_open. Call the returned function to stop listening.
 */
export function installBetaSessionTracking(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const onBackground = () => {
    inBackground = true;
  };
  const onForeground = () => {
    // focus, resume and pageshow can fire while the WebView is still hidden.
    // Only a visible document counts as a real return to the foreground.
    if (!isDocumentVisible()) return;
    const returning = inBackground;
    const dayChanged = beginNewDayIfNeeded();
    inBackground = false;
    if (!returning && !dayChanged) return;
    if (returning) resetSession();
    trackAppOpen();
    trackFeature(currentScreen());
  };
  const onVisibility = () => {
    if (isDocumentVisible()) onForeground();
    else onBackground();
  };
  const onTimer = () => {
    if (!isDocumentVisible()) return;
    if (inBackground) {
      // A missed resume event still counts once the app is visible again.
      onForeground();
      return;
    }
    // Same visible session: only a UTC day rollover starts a new session.
    if (beginNewDayIfNeeded()) {
      trackAppOpen();
      trackFeature(currentScreen());
    }
  };
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("pause", onBackground);
  document.addEventListener("resume", onForeground);
  window.addEventListener("focus", onForeground);
  window.addEventListener("blur", onBackground);
  window.addEventListener("pageshow", onForeground);
  window.addEventListener("pagehide", onBackground);
  const timer = window.setInterval(onTimer, 60_000);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("pause", onBackground);
    document.removeEventListener("resume", onForeground);
    window.removeEventListener("focus", onForeground);
    window.removeEventListener("blur", onBackground);
    window.removeEventListener("pageshow", onForeground);
    window.removeEventListener("pagehide", onBackground);
    window.clearInterval(timer);
  };
}

export function reportBetaCrash(input: { message: string; stack?: string; pathname?: string }): void {
  const id = installId();
  if (!id) return;
  void post("/api/beta/crash", {
    platform: currentPlatform(),
    appVersion: APP_VERSION,
    screen: betaFeatureForPath(input.pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/")),
    // Remove emails, tokens, query strings and other sensitive text before sending.
    message: redactBetaText(input.message || "Unknown error").slice(0, 500),
    stack: input.stack ? redactBetaText(input.stack).slice(0, 4000) : undefined,
  });
}

export function installBetaErrorReporting(): () => void {
  if (typeof window === "undefined") return () => {};
  const onError = (event: ErrorEvent) => {
    reportBetaCrash({
      message: event.message || "Script error",
      stack: event.error?.stack ?? `${event.filename ?? ""}:${event.lineno ?? 0}`,
    });
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    if (reason instanceof Error) {
      reportBetaCrash({ message: reason.message, stack: reason.stack });
    } else if (typeof reason === "string") {
      reportBetaCrash({ message: reason });
    }
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}

export async function submitBetaFeedback(
  message: string,
  pathname = typeof window !== "undefined" ? window.location.pathname : "/",
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = message.trim();
  if (!trimmed) return { ok: false, error: "Write a message first." };
  try {
    const response = await fetch(apiUrl("/api/beta/feedback"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: currentPlatform(),
        appVersion: APP_VERSION,
        screen: betaFeatureForPath(pathname),
        message: trimmed.slice(0, 2000),
      }),
    });
    if (!response.ok) {
      return { ok: false, error: "Could not send feedback right now. Try again in a moment." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not send feedback. Check your connection and try again." };
  }
}

/** Test hook: reset the in-memory per-session event guards. */
export function resetBetaTrackingForTests(): void {
  resetSession();
  inBackground = false;
  activeDay = betaDayKey(new Date());
}
