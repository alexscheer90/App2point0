import { Capacitor } from "@capacitor/core";
import { apiUrl } from "./apiBase";
import { fetchWithRetry } from "./http";
import { GAME_PUSH_TOKEN_STORAGE_KEY as NATIVE_TOKEN_KEY } from "./storageKeys";
import { openGameFromAlert } from "./appDeepLink";
import {
  getFollowedSchoolIds,
  getNotificationPreferences,
  getServerNotificationPreferences,
  saveNotificationPreferences,
  type NotificationPreferences,
} from "./notificationPreferences";
import { normalizeNotificationPreferences } from "@shared/notifications";
import { getInstallationId } from "./installation";

const PENDING_UNSUBSCRIBE_KEY = "mac-push-unsubscribe-pending-v1";

interface PendingUnsubscribe {
  platform: AlertPlatform;
  endpoint?: string;
  token?: string;
}

function readPendingUnsubscribes(): PendingUnsubscribe[] {
  try {
    const raw = window.localStorage.getItem(PENDING_UNSUBSCRIBE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingUnsubscribe =>
        Boolean(item) &&
        typeof item === "object" &&
        ((item as PendingUnsubscribe).platform === "web" ||
          (item as PendingUnsubscribe).platform === "ios" ||
          (item as PendingUnsubscribe).platform === "android"),
    );
  } catch {
    return [];
  }
}

function writePendingUnsubscribes(items: PendingUnsubscribe[]): void {
  try {
    if (items.length === 0) window.localStorage.removeItem(PENDING_UNSUBSCRIBE_KEY);
    else window.localStorage.setItem(PENDING_UNSUBSCRIBE_KEY, JSON.stringify(items.slice(-5)));
  } catch {
    // Blocked storage: the local opt-out still stops new syncs.
  }
}

async function queuePendingUnsubscribe(item: PendingUnsubscribe): Promise<void> {
  const existing = readPendingUnsubscribes().filter(
    (pending) =>
      !(
        pending.platform === item.platform &&
        pending.endpoint === item.endpoint &&
        pending.token === item.token
      ),
  );
  writePendingUnsubscribes([...existing, item]);
}

/** Clear a queued removal after the same device is subscribed again. */
function removePendingUnsubscribe(
  platform: AlertPlatform,
  match: { endpoint?: string; token?: string },
): void {
  const pending = readPendingUnsubscribes();
  const next = pending.filter((item) => {
    if (item.platform !== platform) return true;
    if (platform === "web") {
      return !match.endpoint || item.endpoint !== match.endpoint;
    }
    return !match.token || item.token !== match.token;
  });
  if (next.length !== pending.length) writePendingUnsubscribes(next);
}

/** Retry server removals that could not reach the service while the user was offline. */
export async function flushPendingUnsubscribes(): Promise<void> {
  const pending = readPendingUnsubscribes();
  if (pending.length === 0) return;
  const remaining: PendingUnsubscribe[] = [];
  for (const item of pending) {
    try {
      if (item.platform === "web" && item.endpoint) {
        await postJson("/api/push/unsubscribe", { platform: "web", endpoint: item.endpoint });
      } else if (item.token) {
        await postJson("/api/push/unsubscribe", { platform: item.platform, token: item.token });
      }
    } catch {
      remaining.push(item);
    }
  }
  writePendingUnsubscribes(remaining);
}

/**
 * Notifications on the reader's device.
 *
 * The website uses Web Push through the service worker at /sw.js. The iPhone
 * and Android apps use the native push service. The server keeps only a push
 * address/token and the reader's notification preferences, with no account.
 */

export type AlertPlatform = "web" | "android" | "ios";

export interface GameAlertState {
  /** Notifications are on and the device has a live subscription. */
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

/** The schools a reader follows, including a favorite school picked before the lists merged. */
export function currentAlertSchools(): string[] {
  return getFollowedSchoolIds();
}

let configPromise: Promise<PushConfig> | null = null;

export async function getPushConfig(): Promise<PushConfig> {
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

function serverPreferences(enabled = true): NotificationPreferences {
  const base = getNotificationPreferences();
  const server = getServerNotificationPreferences({ ...base, enabled });
  return { ...server, enabled };
}

// ---------------------------------------------------------------------------
// Phone apps (native push)
// ---------------------------------------------------------------------------

let nativeToken: string | null = null;
let nativeListenersReady = false;

/** Other features (Live Activities) can follow native push token rotation. */
export type NativeTokenListener = (token: string, platform: "ios" | "android") => void;
const nativeTokenListeners = new Set<NativeTokenListener>();

export function addNativeTokenListener(listener: NativeTokenListener): () => void {
  nativeTokenListeners.add(listener);
  return () => {
    nativeTokenListeners.delete(listener);
  };
}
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

async function postNativeSubscription(token: string, preferences?: NotificationPreferences): Promise<void> {
  const prefs = preferences ?? serverPreferences(true);
  const installationId = await getInstallationId();
  const platform = currentPlatform();
  await postJson("/api/push/subscribe", {
    platform,
    token,
    schools: prefs.scope.schools,
    preferences: prefs,
    ...(installationId ? { installationId } : {}),
  });
  removePendingUnsubscribe(platform, { token });
}

/**
 * Remove the server row for this device when the OS permission is denied or
 * revoked. Local preferences stay enabled so alerts return automatically when
 * the reader grants permission again.
 */
async function withdrawNativePushSubscription(platform: AlertPlatform): Promise<void> {
  const token = nativeToken || readCachedNativeToken();
  if (!token) return;
  try {
    await postJson("/api/push/unsubscribe", { platform, token });
    removePendingUnsubscribe(platform, { token });
  } catch {
    await queuePendingUnsubscribe({ platform, token });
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
      const platform = currentPlatform() === "ios" ? "ios" : "android";
      for (const listener of Array.from(nativeTokenListeners)) {
        try {
          listener(token.value, platform);
        } catch {
          // A listener must not break the push registration path.
        }
      }
      if (pendingRegistration) {
        window.clearTimeout(pendingRegistration.timer);
        const pending = pendingRegistration;
        pendingRegistration = null;
        pending.resolve(token.value);
        return;
      }
      // A token can rotate while the app is open or in the background. Send
      // the new token with the current preferences so delivery keeps working.
      if (getNotificationPreferences().enabled) {
        void postNativeSubscription(token.value).catch(() => {});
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
      // A tap opens the matching game, school, article or screen. Game-start
      // payloads keep their ?listen=1 path; newer payloads carry their own url.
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

/** The native FCM/APNs device token for ordinary push notifications, if available. */
export async function getNativePushToken(): Promise<string | null> {
  if (!isNative()) return null;
  try {
    await loadNativePush();
    return await registerNativeToken(false);
  } catch {
    return null;
  }
}

// Serialize preference syncs so a quick burst of changes cannot race and leave
// the server with an older copy.
let syncInFlight: Promise<void> | null = null;
let syncQueued = false;

async function performSync(): Promise<void> {
  const target = currentPlatform();
  const prefs = getNotificationPreferences();
  if (!prefs.enabled) return;

  if (target === "web") {
    if (!webPushSupported()) return;
    if (Notification.permission !== "granted") {
      if (Notification.permission === "denied") {
        const subscription = await currentWebSubscription();
        if (subscription) {
          try {
            await postJson("/api/push/unsubscribe", {
              platform: "web",
              endpoint: subscription.endpoint,
            });
            removePendingUnsubscribe("web", { endpoint: subscription.endpoint });
          } catch {
            await queuePendingUnsubscribe({ platform: "web", endpoint: subscription.endpoint });
          }
        }
      }
      return;
    }
    const subscription = await currentWebSubscription();
    if (!subscription) return;
    const server = serverPreferences(true);
    const installationId = await getInstallationId();
    await postJson("/api/push/subscribe", {
      ...webSubscriptionBody(subscription),
      schools: server.scope.schools,
      preferences: server,
      ...(installationId ? { installationId } : {}),
    });
    removePendingUnsubscribe("web", { endpoint: subscription.endpoint });
    return;
  }

  const module = await loadNativePush();
  const permission = await module.PushNotifications.checkPermissions();
  if (permission.receive !== "granted") {
    if (permission.receive === "denied") {
      await withdrawNativePushSubscription(target);
    }
    return;
  }
  const token = await registerNativeToken(false);
  await postNativeSubscription(token);
}

/** Send the current preference object to the server for an enabled device. */
export async function syncNotificationPreferences(): Promise<void> {
  if (syncInFlight) {
    syncQueued = true;
    return syncInFlight;
  }
  syncInFlight = (async () => {
    try {
      do {
        syncQueued = false;
        await performSync();
      } while (syncQueued);
    } catch (error) {
      console.warn(
        "Could not update notification preferences:",
        error instanceof Error ? error.message : error,
      );
    } finally {
      syncInFlight = null;
    }
  })();
  return syncInFlight;
}

/**
 * Called once when the app starts. It attaches the alert-tap listener, moves
 * old beta game-alert settings to the new preference model, and refreshes the
 * device token and preferences when notifications are on.
 */
let alertLifecycleHooked = false;

function hookAlertLifecycle(): void {
  if (alertLifecycleHooked || typeof window === "undefined") return;
  alertLifecycleHooked = true;
  window.addEventListener("online", () => {
    void flushPendingUnsubscribes();
    if (getNotificationPreferences().enabled) void syncNotificationPreferences();
  });
}

export async function initGameAlertsOnLaunch(): Promise<void> {
  hookAlertLifecycle();
  try {
    // Reading preferences also runs the one-time migration from 2.0.x.
    getNotificationPreferences();
    await flushPendingUnsubscribes();
    if (!isNative()) {
      if (getNotificationPreferences().enabled) await syncNotificationPreferences();
      return;
    }
    const module = await loadNativePush();
    if (!getNotificationPreferences().enabled) return;
    const permission = await module.PushNotifications.checkPermissions();
    if (permission.receive === "granted") {
      const token = await registerNativeToken(true);
      if (token) await postNativeSubscription(token);
    } else if (permission.receive === "denied") {
      await withdrawNativePushSubscription(currentPlatform());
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
  const masterOn = getNotificationPreferences().enabled;

  if (target === "web") {
    if (!webPushSupported()) return { enabled: false, supported: false, blocked: false };
    const blocked = Notification.permission === "denied";
    const subscription = await currentWebSubscription();
    const enabled = masterOn && Notification.permission === "granted" && Boolean(subscription);
    return { enabled, supported: true, blocked };
  }

  let supported = true;
  try {
    supported = (await getPushConfig()).platforms[target];
  } catch {
    // Offline: let the reader try. The subscribe request will tell the truth.
    supported = true;
  }

  let permissionState = "granted";
  try {
    const module = await loadNativePush();
    const permission = await module.PushNotifications.checkPermissions();
    permissionState = permission.receive || "prompt";
  } catch {
    // No permission answer; the enable step asks again.
  }
  const blocked = permissionState === "denied";
  return {
    enabled: masterOn && supported && !blocked && permissionState === "granted",
    supported,
    blocked,
  };
}

export async function enableGameAlerts(
  schools: string[],
  preferencesOverride?: NotificationPreferences,
): Promise<EnableAlertResult> {
  const target = currentPlatform();
  const base = normalizeNotificationPreferences(
    preferencesOverride ? { ...preferencesOverride, enabled: true } : { ...getNotificationPreferences(), enabled: true },
  );
  const server = getServerNotificationPreferences(base);
  const list = Array.from(new Set((schools ?? []).filter(Boolean)));
  // Keep the legacy call working when it passes an explicit school list.
  if (server.scope.schools.length === 0 && list.length > 0) {
    server.scope.schools = list;
  }
  if (!Object.values(server.categories).some(Boolean)) {
    return { ok: false, message: "Choose at least one notification type first." };
  }
  if (
    server.scope.schools.length === 0 &&
    !server.scope.conferenceWide &&
    server.scope.events.length === 0 &&
    !server.categories.conference_news
  ) {
    return {
      ok: false,
      message:
        "Follow or pick a school, turn on conference-wide coverage, follow a game, or choose conference news first.",
    };
  }

  let config: PushConfig;
  try {
    config = await getPushConfig();
  } catch {
    return { ok: false, message: "Could not reach the alert service. Try again." };
  }
  if (!config.platforms[target]) {
    return { ok: false, message: "Alerts are not available yet. The server push service is not configured." };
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
      const installationId = await getInstallationId();
      await postJson("/api/push/subscribe", {
        ...webSubscriptionBody(subscription),
        schools: server.scope.schools,
        preferences: server,
        ...(installationId ? { installationId } : {}),
      });
      removePendingUnsubscribe("web", { endpoint: subscription.endpoint });
    } catch (error) {
      if (created && subscription) {
        try {
          await subscription.unsubscribe();
        } catch {
          // The browser already dropped it.
        }
      }
      console.warn(
        "Could not turn on alerts:",
        error instanceof Error ? error.message : error,
      );
      return { ok: false, message: "Could not turn on alerts. Try again." };
    }

    saveNotificationPreferences({ ...base, enabled: true });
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
    const installationId = await getInstallationId();
    await postJson("/api/push/subscribe", {
      platform: target,
      token,
      schools: server.scope.schools,
      preferences: server,
      ...(installationId ? { installationId } : {}),
    });
    removePendingUnsubscribe(target, { token });
    saveNotificationPreferences({ ...base, enabled: true });
    return { ok: true };
  } catch (error) {
    console.warn(
      "Could not turn on alerts:",
      error instanceof Error ? error.message : error,
    );
    return { ok: false, message: "Could not turn on alerts. Try again." };
  }
}

export async function disableGameAlerts(): Promise<void> {
  const target = currentPlatform();
  saveNotificationPreferences({ ...getNotificationPreferences(), enabled: false });

  if (target === "web") {
    const subscription = await currentWebSubscription();
    if (!subscription) return;
    try {
      await postJson("/api/push/unsubscribe", {
        platform: "web",
        endpoint: subscription.endpoint,
      });
    } catch {
      // Offline or server busy: keep the removal queued and retry when reachable.
      await queuePendingUnsubscribe({ platform: "web", endpoint: subscription.endpoint });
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
      // Offline or server busy: keep the removal queued and retry when reachable.
      await queuePendingUnsubscribe({ platform: target, token });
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
export async function syncGameAlertFollows(_schools: string[]): Promise<void> {
  if (!getNotificationPreferences().enabled) return;
  await syncNotificationPreferences();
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
