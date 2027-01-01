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
import { getInstallationId } from "./installation";

/**
 * Opt-in beta diagnostics and feedback.
 *
 * Usage and crash reports are off unless the reader turns on
 * "Share optional beta diagnostics" in Settings. When on:
 * - a random beta ID is created on this device (not a phone or ad ID),
 * - only a broad screen category, platform and app version are sent,
 * - turning it off deletes the beta ID from this device.
 * Beta feedback is sent only when the reader presses Submit.
 */

import {
  BETA_DIAGNOSTICS_STORAGE_KEY as CONSENT_KEY,
  BETA_INSTALL_ID_STORAGE_KEY as INSTALL_ID_KEY,
  BETA_OUTBOX_STORAGE_KEY as OUTBOX_KEY,
} from "./storageKeys";
import {
  BETA_CONSENT_VERSION,
  consentNeedsRenewal,
  isConsentOn,
  type ConsentRecord,
} from "@shared/privacy";
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const MAX_PENDING_REPORTS = 10;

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

function makeInstallId(): string | null {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch {
    // Fall through: without secure randomness no beta ID is created.
  }
  return null;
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

interface PendingReport {
  path: string;
  body: unknown;
}

function readOutbox(store: Storage): PendingReport[] {
  try {
    const raw = store.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PendingReport =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as PendingReport).path === "string" &&
          ((item as PendingReport).path === "/api/beta/events" ||
            (item as PendingReport).path === "/api/beta/crash"),
      )
      .slice(-MAX_PENDING_REPORTS);
  } catch {
    return [];
  }
}

function writeOutbox(store: Storage, items: PendingReport[]): void {
  try {
    if (items.length === 0) store.removeItem(OUTBOX_KEY);
    else store.setItem(OUTBOX_KEY, JSON.stringify(items.slice(-MAX_PENDING_REPORTS)));
  } catch {
    // Blocked storage: pending reports stay unsent.
  }
}

function queuePendingReport(path: string, body: unknown): void {
  const store = storage();
  if (!store || !isConsentOn(store.getItem(CONSENT_KEY))) return;
  writeOutbox(store, [...readOutbox(store), { path, body }]);
}

async function postBetaEvent(body: Record<string, unknown>): Promise<void> {
  const installationId = await getInstallationId();
  await post(
    "/api/beta/events",
    installationId ? { ...body, installationId } : body,
    true,
    true,
  );
}

function post(path: string, body: unknown, keepalive = true, queueOnFailure = false): Promise<Response | null> {
  const store = storage();
  // Check consent again right before sending, so withdrawing consent stops
  // future reporting at once, even if a timer or event fires later.
  if (!store || !isConsentOn(store.getItem(CONSENT_KEY))) return Promise.resolve(null);
  try {
    return fetch(apiUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive,
    }).catch(() => {
      if (queueOnFailure) queuePendingReport(path, body);
      return null;
    });
  } catch {
    if (queueOnFailure) queuePendingReport(path, body);
    return Promise.resolve(null);
  }
}

/** Send queued opt-in reports, but only while consent is still on. */
export async function flushBetaOutbox(): Promise<void> {
  const store = storage();
  if (!store || !isConsentOn(store.getItem(CONSENT_KEY))) return;
  const pending = readOutbox(store);
  if (pending.length === 0) return;
  const remaining: PendingReport[] = [];
  for (const item of pending) {
    if (!isConsentOn(store.getItem(CONSENT_KEY))) return;
    try {
      const response = await fetch(apiUrl(item.path), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.body),
      });
      if (!response.ok && response.status >= 500) remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  writeOutbox(store, remaining);
}

function writeConsent(store: Storage, status: "on" | "off"): void {
  const record: ConsentRecord = {
    status,
    version: BETA_CONSENT_VERSION,
    updatedAt: new Date().toISOString(),
  };
  store.setItem(CONSENT_KEY, JSON.stringify(record));
}

export function getBetaConsent(): boolean {
  return isConsentOn(storage()?.getItem(CONSENT_KEY));
}

/** True when a stored opt-in was made under an older disclosure version. */
export function betaConsentNeedsRenewal(): boolean {
  return consentNeedsRenewal(storage()?.getItem(CONSENT_KEY), BETA_CONSENT_VERSION);
}

function installId(): string | null {
  const store = storage();
  if (!store || !isConsentOn(store.getItem(CONSENT_KEY))) return null;
  let id = store.getItem(INSTALL_ID_KEY);
  if (!id) {
    const created = makeInstallId();
    if (!created) return null;
    id = created;
    store.setItem(INSTALL_ID_KEY, id);
  }
  return id;
}

/**
 * Turn optional beta diagnostics on or off. Turning them off removes the beta
 * ID and every pending report at once, so nothing queued can be sent later.
 */
export function setBetaConsent(enabled: boolean): void {
  const store = storage();
  if (!store) return;
  try {
    if (enabled) {
      writeConsent(store, "on");
      installId();
      activeDay = betaDayKey(new Date());
      inBackground = false;
      resetSession();
      trackAppOpen();
      trackFeature(typeof window !== "undefined" ? window.location.pathname : "/");
      void flushBetaOutbox();
    } else {
      writeConsent(store, "off");
      store.removeItem(INSTALL_ID_KEY);
      store.removeItem(OUTBOX_KEY);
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
  void postBetaEvent({
    installId: id,
    platform: currentPlatform(),
    appVersion: APP_VERSION,
    event: "app_open",
  });
  void flushBetaOutbox();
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
  void postBetaEvent({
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
  }, true, true);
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
