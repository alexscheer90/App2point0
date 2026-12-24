import { Capacitor } from "@capacitor/core";
import { betaFeatureForPath, type BetaPlatform, type BetaScreenFeature } from "@shared/beta";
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

const CONSENT_KEY = "mac-beta-diagnostics-v1";
const INSTALL_ID_KEY = "mac-beta-install-id-v1";
const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";

const trackedThisSession = new Set<string>();
let appOpenSent = false;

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
      trackedThisSession.clear();
      appOpenSent = false;
      trackAppOpen();
      trackFeature(typeof window !== "undefined" ? window.location.pathname : "/");
    } else {
      store.setItem(CONSENT_KEY, "off");
      store.removeItem(INSTALL_ID_KEY);
      trackedThisSession.clear();
      appOpenSent = false;
    }
  } catch {
    // Storage can be full or blocked; diagnostics simply stay off.
  }
}

export function trackAppOpen(): void {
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

export function reportBetaCrash(input: { message: string; stack?: string; pathname?: string }): void {
  const id = installId();
  if (!id) return;
  void post("/api/beta/crash", {
    platform: currentPlatform(),
    appVersion: APP_VERSION,
    screen: betaFeatureForPath(input.pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/")),
    message: String(input.message || "Unknown error").slice(0, 500),
    stack: input.stack ? String(input.stack).slice(0, 4000) : undefined,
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
  trackedThisSession.clear();
  appOpenSent = false;
}
