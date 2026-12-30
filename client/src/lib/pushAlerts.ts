import { Capacitor } from "@capacitor/core";
import { apiUrl } from "./apiBase";
import { fetchWithRetry } from "./http";
import {
  GAME_ALERTS_STORAGE_KEY as ENABLED_KEY,
  GAME_PUSH_TOKEN_STORAGE_KEY as NATIVE_TOKEN_KEY,
} from "./storageKeys";
import { openGameFromAlert } from "./appDeepLink";
import { getFavoriteSchoolId } from "./favoriteSchool";
import { getFollowing } from "../hooks/useFollowing";

/**
 * Game-start alerts on the reader's device.
 *
 * On the website this uses Web Push through the service worker at /sw.js. In
 * the iPhone and Android apps it uses the native push service. Either way the
 * server keeps only a push address and the schools the reader follows.
 */

export type AlertPlatform = "web" | "android" | "ios";

export interface GameAlertState {
  /** Alerts are on and the device has a live subscription. */
  enabled: boolean;
  /** This browser or app build can use alerts. */
  supported: boolean;
  /** Notification permission is blocked in the phone or browser settings. */
  blocked: boolean;
}

export interface EnableAlertResult {
  ok: boolean;
  message?: string;
}

export interface TestAlertResult {
  ok: boolean;
  message?: string;
}

interface PushConfig {
  platforms: Record<AlertPlatform, boolean>;
  webPushPublicKey: string | null;
}

type NativePushModule = typeof import("@capacitor/push-notifications");


function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

function currentPlatform(): AlertPlatform {
  if (!isNative()) return "web";
  return Capacitor.getPlatform() === "ios" ? "ios" : "android";
}

function webPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function readEnabled(target: AlertPlatform): boolean {
  try {
    const raw = window.localStorage.getItem(ENABLED_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { enabled?: boolean; platform?: string };
    return parsed.enabled === true && parsed.platform === target;
  } catch {
    return false;
  }
}

function writeEnabled(target: AlertPlatform, enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(ENABLED_KEY, JSON.stringify({ enabled: true, platform: target }));
    } else {
      window.localStorage.removeItem(ENABLED_KEY);
    }
  } catch {
    // Blocked storage must not break Settings.
  }
}

/** The schools a reader follows, including a favorite school picked before the lists merged. */
export function currentAlertSchools(): string[] {
  const following = getFollowing();
  const schools = [...following.schools];
  const favorite = getFavoriteSchoolId();
  if (favorite && !schools.includes(favorite)) schools.push(favorite);
  return Array.from(new Set(schools.filter(Boolean)));
}

let configPromise: Promise<PushConfig> | null = null;

async function getPushConfig(): Promise<PushConfig> {
  if (!configPromise) {
    configPromise = fetchWithRetry(apiUrl("/api/push/config"), {
      attempts: 3,
      timeoutMs: 10_000,
      retryDelayMs: 1_500,
      maxDelayMs: 6_000,
      reportStatus: false,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not read alert settings.");
        const data = (await response.json()) as {
          platforms?: Partial<Record<AlertPlatform, boolean>>;
          webPushPublicKey?: string | null;
        };
        return {
          platforms: {
            web: data.platforms?.web !== false,
            android: Boolean(data.platforms?.android),
            ios: Boolean(data.platforms?.ios),
          },
          webPushPublicKey:
            typeof data.webPushPublicKey === "string" ? data.webPushPublicKey : null,
        };
      })
      .catch((error) => {
        configPromise = null;
        throw error;
      });
  }
  return configPromise;
}

async function postJson(path: string, body: unknown): Promise<void> {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let message = "";
    try {
      const data = (await response.json()) as { error?: string };
      message = data?.error ?? "";
    } catch {
      // No message in the reply.
    }
    throw new Error(message || "The alert request failed.");
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    output[index] = raw.charCodeAt(index);
  }
  return output;
}

/** True when a browser subscription was made with the server's current key. */
function keysMatch(subscription: PushSubscription, expected: Uint8Array): boolean {
  const current = subscription.options?.applicationServerKey;
  if (!current) return false;
  const bytes = ArrayBuffer.isView(current)
    ? new Uint8Array(current.buffer, current.byteOffset, current.byteLength)
    : new Uint8Array(current as ArrayBuffer);
  return (
    bytes.length === expected.length &&
    bytes.every((value, index) => value === expected[index])
  );
}

// ---------------------------------------------------------------------------
// Website (Web Push)
// ---------------------------------------------------------------------------

async function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  return registration;
}

async function currentWebSubscription(): Promise<PushSubscription | null> {
  if (!webPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

function webSubscriptionBody(subscription: PushSubscription) {
  const json = subscription.toJSON();
  return {
    platform: "web" as const,
    subscription: {
      endpoint: json.endpoint ?? subscription.endpoint,
      expirationTime: json.expirationTime ?? null,
      keys: {
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Phone apps (native push)
// ---------------------------------------------------------------------------

let nativeToken: string | null = null;
let nativeListenersReady = false;
let pendingRegistration: {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  timer: number;
} | null = null;

function readCachedNativeToken(): string | null {
  try {
    const raw = window.localStorage.getItem(NATIVE_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { platform?: string; token?: string };
    return parsed.platform === currentPlatform() && parsed.token ? parsed.token : null;
  } catch {
    return null;
  }
}

function cacheNativeToken(token: string): void {
  nativeToken = token;
  try {
    window.localStorage.setItem(
      NATIVE_TOKEN_KEY,
      JSON.stringify({ platform: currentPlatform(), token }),
    );
  } catch {
    // Blocked storage only means the token is asked for again on the next launch.
  }
}

async function loadNativePush(): Promise<NativePushModule> {
  const module = await import("@capacitor/push-notifications");
  const PushNotifications = module.PushNotifications;
  if (!nativeListenersReady) {
    nativeListenersReady = true;

    void PushNotifications.addListener("registration", (token) => {
      if (!token?.value) return;
      cacheNativeToken(token.value);
      if (pendingRegistration) {
        window.clearTimeout(pendingRegistration.timer);
        const pending = pendingRegistration;
        pendingRegistration = null;
        pending.resolve(token.value);
      }
    }).catch(() => {});

    void PushNotifications.addListener("registrationError", (error) => {
      if (!pendingRegistration) return;
      window.clearTimeout(pendingRegistration.timer);
      const pending = pendingRegistration;
      pendingRegistration = null;
      pending.reject(new Error(error?.error || "Could not turn on alerts."));
    }).catch(() => {});

    void PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
      // One tap on the alert opens the game screen with ?listen=1.
      openGameFromAlert(action?.notification?.data);
    }).catch(() => {});
  }
  return module;
}

async function registerNativeToken(force: boolean): Promise<string> {
  const module = await loadNativePush();
  if (!force) {
    const cached = nativeToken || readCachedNativeToken();
    if (cached) {
      nativeToken = cached;
      return cached;
    }
  }

  return await new Promise<string>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      if (!pendingRegistration) return;
      pendingRegistration = null;
      reject(new Error("The push service did not answer. Try again."));
    }, 20_000);
    pendingRegistration = { resolve, reject, timer };
    module.PushNotifications.register().catch((error: unknown) => {
      if (!pendingRegistration) return;
      window.clearTimeout(pendingRegistration.timer);
      pendingRegistration = null;
      reject(error instanceof Error ? error : new Error("Could not turn on alerts."));
    });
  });
}

/**
 * Called once when the app starts. It attaches the alert-tap listener and
 * refreshes the device token when alerts are on, because a push token can
 * change between launches.
 */
export async function initGameAlertsOnLaunch(): Promise<void> {
  if (!isNative()) return;
  try {
    await loadNativePush();
    if (!readEnabled(currentPlatform())) return;
    const token = await registerNativeToken(true);
    if (token) {
      await postJson("/api/push/subscribe", {
        platform: currentPlatform(),
        token,
        schools: currentAlertSchools(),
      });
    }
  } catch {
    // Alerts stay as they are when the network or push service is down.
  }
}

// ---------------------------------------------------------------------------
// Public actions for Settings
// ---------------------------------------------------------------------------

export async function getGameAlertState(): Promise<GameAlertState> {
  const target = currentPlatform();

  if (target === "web") {
    if (!webPushSupported()) return { enabled: false, supported: false, blocked: false };
    const blocked = Notification.permission === "denied";
    const subscription = await currentWebSubscription();
    const enabled =
      readEnabled(target) && Notification.permission === "granted" && Boolean(subscription);
    return { enabled, supported: true, blocked };
  }

  let supported = true;
  try {
    supported = (await getPushConfig()).platforms[target];
  } catch {
    // Offline: let the reader try. The subscribe request will tell the truth.
    supported = true;
  }

  let blocked = false;
  try {
    const module = await loadNativePush();
    const permission = await module.PushNotifications.checkPermissions();
    blocked = permission.receive === "denied";
  } catch {
    // No permission answer; the enable step asks again.
  }

  return { enabled: readEnabled(target) && !blocked, supported, blocked };
}

export async function enableGameAlerts(schools: string[]): Promise<EnableAlertResult> {
  const target = currentPlatform();
  const list = Array.from(new Set(schools.filter(Boolean)));
  if (list.length === 0) return { ok: false, message: "Follow a school first." };

  let config: PushConfig;
  try {
    config = await getPushConfig();
  } catch {
    return { ok: false, message: "Could not reach the alert service. Try again." };
  }
  if (!config.platforms[target]) {
    return { ok: false, message: "Alerts are not available for this app build yet." };
  }

  if (target === "web") {
    if (!webPushSupported()) {
      return {
        ok: false,
        message:
          "This browser cannot show alerts. On an iPhone, add the app to your Home Screen first.",
      };
    }
    if (!config.webPushPublicKey) {
      return { ok: false, message: "Alerts are not ready yet. Try again later." };
    }

    let permission: NotificationPermission;
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
    if (permission !== "granted") {
      return {
        ok: false,
        message:
          permission === "denied"
            ? "Notifications are blocked. Turn them on in your browser settings, then try again."
            : "Alerts need notification permission. Try again and choose Allow.",
      };
    }

    let subscription: PushSubscription | null = null;
    let created = false;
    try {
      const serverKey = urlBase64ToUint8Array(config.webPushPublicKey);
      const registration = await registerServiceWorker();
      subscription = await registration.pushManager.getSubscription();
      // A browser subscription is tied to the key that made it. Make a new one
      // if the server's web push key has changed since the last visit.
      if (subscription && !keysMatch(subscription, serverKey)) {
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: serverKey,
        });
        created = true;
      }
      await postJson("/api/push/subscribe", {
        ...webSubscriptionBody(subscription),
        schools: list,
      });
    } catch (error) {
      if (created && subscription) {
        try {
          await subscription.unsubscribe();
        } catch {
          // The browser already dropped it.
        }
      }
      console.warn(
        "Could not turn on game alerts:",
        error instanceof Error ? error.message : error,
      );
      return { ok: false, message: "Could not turn on alerts. Try again." };
    }

    writeEnabled(target, true);
    return { ok: true };
  }

  try {
    const module = await loadNativePush();
    const permission = await module.PushNotifications.requestPermissions();
    if (permission.receive !== "granted") {
      return {
        ok: false,
        message:
          permission.receive === "denied"
            ? "Notifications are blocked. Turn them on in your phone settings, then try again."
            : "Alerts need notification permission. Try again and choose Allow.",
      };
    }
    const token = await registerNativeToken(false);
    await postJson("/api/push/subscribe", { platform: target, token, schools: list });
    writeEnabled(target, true);
    return { ok: true };
  } catch (error) {
    console.warn(
      "Could not turn on game alerts:",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, message: "Could not turn on alerts. Try again." };
  }
}

export async function disableGameAlerts(): Promise<void> {
  const target = currentPlatform();
  writeEnabled(target, false);

  if (target === "web") {
    const subscription = await currentWebSubscription();
    if (!subscription) return;
    try {
      await postJson("/api/push/unsubscribe", {
        platform: "web",
        endpoint: subscription.endpoint,
      });
    } catch {
      // Unsubscribing below also makes the old endpoint stop working.
    }
    try {
      await subscription.unsubscribe();
    } catch {
      // Already gone.
    }
    return;
  }

  const token = nativeToken || readCachedNativeToken();
  if (token) {
    try {
      await postJson("/api/push/unsubscribe", { platform: target, token });
    } catch {
      // Unregistering below also invalidates the token.
    }
  }
  try {
    const module = await loadNativePush();
    await module.PushNotifications.unregister();
  } catch {
    // Nothing was registered.
  }
  nativeToken = null;
  try {
    window.localStorage.removeItem(NATIVE_TOKEN_KEY);
  } catch {
    // Storage is blocked.
  }
}

/** Send the current school list for an alert subscription that is already on. */
export async function syncGameAlertFollows(schools: string[]): Promise<void> {
  const target = currentPlatform();
  if (!readEnabled(target)) return;
  const list = Array.from(new Set(schools.filter(Boolean)));

  try {
    if (target === "web") {
      if (!webPushSupported() || Notification.permission !== "granted") return;
      const subscription = await currentWebSubscription();
      if (!subscription) return;
      await postJson("/api/push/subscribe", {
        ...webSubscriptionBody(subscription),
        schools: list,
      });
      return;
    }

    const token = await registerNativeToken(false);
    await postJson("/api/push/subscribe", { platform: target, token, schools: list });
  } catch (error) {
    console.warn(
      "Could not update alert teams:",
      error instanceof Error ? error.message : error,
    );
  }
}

/** Send one test alert to this device. The server picks a real game with radio. */
export async function sendTestAlert(): Promise<TestAlertResult> {
  const target = currentPlatform();
  try {
    if (target === "web") {
      const subscription = await currentWebSubscription();
      if (!subscription) {
        return { ok: false, message: "Turn alerts off and on again, then send a test." };
      }
      await postJson("/api/push/test", { platform: "web", endpoint: subscription.endpoint });
    } else {
      const token = await registerNativeToken(false);
      await postJson("/api/push/test", { platform: target, token });
    }
    return { ok: true };
  } catch (error) {
    const raw = error instanceof Error ? error.message : "";
    if (error instanceof TypeError || /failed to fetch|load failed|network/i.test(raw)) {
      return { ok: false, message: "Could not reach the alert service. Try again." };
    }
    return { ok: false, message: raw || "Could not send the test alert. Try again." };
  }
}
