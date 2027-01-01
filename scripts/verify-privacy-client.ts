/**
 * Client privacy deletion regression checks:
 * - offline deletion keeps local credentials and reports pending;
 * - an interrupted response keeps credentials and a later retry succeeds;
 * - successful deletion disables notifications, ends local Live Activities,
 *   unsubscribes the push token and clears local credentials and queues;
 * - a later app start or update does not automatically re-subscribe or send
 *   optional beta diagnostics with the deleted installation key.
 *
 * Run with `npx tsx scripts/verify-privacy-client.ts`.
 */
import assert from "node:assert/strict";

class FakeStorage implements Storage {
  private values = new Map<string, string>();
  get length(): number {
    return this.values.size;
  }
  clear(): void {
    this.values.clear();
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.values.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }
}

const localStorage = new FakeStorage();
const sessionStorage = new FakeStorage();

const browserWindow = {
  localStorage,
  sessionStorage,
  location: {
    origin: "https://mobile-maction.test",
    pathname: "/",
    protocol: "https:",
    host: "mobile-maction.test",
    href: "https://mobile-maction.test/",
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  atob: globalThis.atob.bind(globalThis),
};
(globalThis as unknown as { window: typeof browserWindow }).window = browserWindow;
(globalThis as unknown as { document: { visibilityState: string } }).document = {
  visibilityState: "visible",
};

const nativeCalls = { endAll: 0, unregister: 0 };
(globalThis as unknown as { CapacitorCustomPlatform: { name: string } }).CapacitorCustomPlatform = {
  name: "ios",
};
(globalThis as unknown as { Capacitor: unknown }).Capacitor = {
  PluginHeaders: [
    {
      name: "LiveActivity",
      methods: [{ name: "endAll", rtype: "promise" }],
    },
    {
      name: "PushNotifications",
      methods: [
        { name: "addListener", rtype: "promise" },
        { name: "register", rtype: "promise" },
        { name: "unregister", rtype: "promise" },
        { name: "checkPermissions", rtype: "promise" },
      ],
    },
  ],
  nativePromise: async (plugin: string, method: string) => {
    if (plugin === "LiveActivity" && method === "endAll") {
      nativeCalls.endAll += 1;
      return 1;
    }
    if (plugin === "PushNotifications" && method === "unregister") {
      nativeCalls.unregister += 1;
      return {};
    }
    return {};
  },
  nativeCallback: () => {},
};

const INSTALLATION_SECRET_KEY = "mac-installation-secret-v1";
const NOTIFICATION_PREFS_KEY = "mac-notification-preferences-v1";
const LIVE_ACTIVITIES_KEY = "mac-live-activities-v1";
const GAME_PUSH_TOKEN_KEY = "mac-game-push-token-v1";
const GAME_ALERTS_KEY = "mac-game-alerts-v1";
const BETA_CONSENT_KEY = "mac-beta-diagnostics-v1";
const BETA_INSTALL_ID_KEY = "mac-beta-install-id-v1";
const SECURITY_CONSENT_KEY = "mac-security-consent-v1";
const BETA_OUTBOX_KEY = "mac-beta-outbox-v1";
const SECURITY_OUTBOX_KEY = "mac-security-outbox-v1";
const SECURITY_SENT_KEY = "mac-security-sent-v1";
const PUSH_UNSUBSCRIBE_KEY = "mac-push-unsubscribe-pending-v1";

const secretValue = "A".repeat(43);
const activityId = "activity-privacy-test-12345678";
const activitySecret = "B".repeat(43);
const liveRecord = [
  {
    activityId,
    gameId: "privacy-game-1",
    platform: "ios",
    startedAt: new Date().toISOString(),
    activitySecret,
  },
];

localStorage.setItem(INSTALLATION_SECRET_KEY, secretValue);
localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify({ enabled: true, version: 1 }));
localStorage.setItem(LIVE_ACTIVITIES_KEY, JSON.stringify(liveRecord));
localStorage.setItem(GAME_PUSH_TOKEN_KEY, JSON.stringify({ platform: "ios", token: "native-token-12345678901234567890" }));
localStorage.setItem(GAME_ALERTS_KEY, JSON.stringify({ enabled: true, platform: "ios" }));
localStorage.setItem(BETA_CONSENT_KEY, "on");
localStorage.setItem(BETA_INSTALL_ID_KEY, "11111111-2222-3333-4444-555555555555");
localStorage.setItem(SECURITY_CONSENT_KEY, "on");
localStorage.setItem(BETA_OUTBOX_KEY, JSON.stringify([{ path: "/api/beta/events", body: {} }]));
localStorage.setItem(SECURITY_OUTBOX_KEY, JSON.stringify([{ path: "/api/security/report", body: {} }]));
localStorage.setItem(SECURITY_SENT_KEY, JSON.stringify(["debugger"]));
localStorage.setItem(PUSH_UNSUBSCRIBE_KEY, JSON.stringify([{ platform: "ios", token: "old-token" }]));
sessionStorage.setItem("mac-cache:test", "cached");

let fetchMode: "offline" | "interrupted" | "success" = "offline";
const requests: Array<{ url: string; method: string; body?: unknown }> = [];

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const method = init?.method ?? "GET";
  let parsedBody: unknown = undefined;
  if (typeof init?.body === "string") {
    try {
      parsedBody = JSON.parse(init.body);
    } catch {
      parsedBody = init.body;
    }
  }
  requests.push({ url, method, body: parsedBody });
  if (url.includes("/api/privacy/delete")) {
    if (fetchMode === "offline") throw new TypeError("Failed to fetch");
    if (fetchMode === "interrupted") {
      await new Promise((resolve) => setTimeout(resolve, 5));
      throw new TypeError("The response was interrupted");
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          ok: true,
          deleted: { pushSubscriptions: 1, liveActivities: 1, betaUsageRows: 1, securityFlags: 1 },
          completedAt: new Date().toISOString(),
        };
      },
    } as Response;
  }
  return {
    ok: true,
    status: 200,
    async json() {
      return {};
    },
  } as Response;
}) as typeof fetch;

const privacy = await import("../client/src/lib/privacyControls");
const installation = await import("../client/src/lib/installation");
const prefs = await import("../client/src/lib/notificationPreferences");
const pushAlerts = await import("../client/src/lib/pushAlerts");
const liveActivities = await import("../client/src/lib/liveActivities");
const beta = await import("../client/src/lib/betaMonitoring");

try {
  assert.equal(installation.getInstallationSecret(), secretValue);

  // 1. Offline request: pending, credentials and local records stay.
  fetchMode = "offline";
  const offline = await privacy.requestServerDeletion();
  assert.equal(offline.status, "pending");
  assert.equal(localStorage.getItem(INSTALLATION_SECRET_KEY), secretValue);
  assert.equal(localStorage.getItem(LIVE_ACTIVITIES_KEY) !== null, true);
  assert.equal(prefs.getNotificationPreferences().enabled, true);
  assert.equal(liveActivities.getLiveActivityRecords().length, 1);
  assert.equal(nativeCalls.endAll, 0);
  console.log("ok - offline deletion keeps local credentials and reports pending");

  // 2. Interrupted response: pending, credentials stay. The server may have
  // processed the first request, so the safe retry must be allowed and
  // idempotent from the client's point of view.
  fetchMode = "interrupted";
  const interrupted = await privacy.requestServerDeletion();
  assert.equal(interrupted.status, "pending");
  assert.equal(localStorage.getItem(INSTALLATION_SECRET_KEY), secretValue);
  assert.equal(liveActivities.getLiveActivityRecords().length, 1);
  assert.equal(nativeCalls.endAll, 0);
  console.log("ok - interrupted response keeps local credentials and reports pending");

  // 3. Successful retry disables notifications, ends local Live Activities,
  // unsubscribes the device token and clears local credentials and queues.
  fetchMode = "success";
  const deleted = await privacy.requestServerDeletion();
  assert.equal(deleted.status, "deleted");
  assert.deepEqual(deleted.status === "deleted" ? deleted.deleted : null, {
    pushSubscriptions: 1,
    liveActivities: 1,
    betaUsageRows: 1,
    securityFlags: 1,
  });
  assert.equal(nativeCalls.endAll, 1, "local Live Activities were ended");
  assert.ok(nativeCalls.unregister >= 1, "native push registration was removed");
  const unsubscribeRequest = requests.find((request) => request.url.includes("/api/push/unsubscribe"));
  assert.ok(unsubscribeRequest, "device token unsubscribe was sent");
  assert.deepEqual(unsubscribeRequest?.body, {
    platform: "ios",
    token: "native-token-12345678901234567890",
  });
  const deleteRequest = requests.find((request) => request.url.includes("/api/privacy/delete"));
  assert.ok(deleteRequest?.body && typeof deleteRequest.body === "object");
  assert.equal((deleteRequest?.body as { installationSecret?: string }).installationSecret, secretValue);
  assert.deepEqual(
    (deleteRequest?.body as { activities?: unknown }).activities,
    [{ activityId, activitySecret }],
  );

  assert.equal(localStorage.getItem(INSTALLATION_SECRET_KEY), null);
  assert.equal(localStorage.getItem(BETA_INSTALL_ID_KEY), null);
  assert.equal(localStorage.getItem(BETA_CONSENT_KEY), null);
  assert.equal(localStorage.getItem(SECURITY_CONSENT_KEY), null);
  assert.equal(localStorage.getItem(GAME_PUSH_TOKEN_KEY), null);
  assert.equal(localStorage.getItem(GAME_ALERTS_KEY), null);
  assert.equal(localStorage.getItem(LIVE_ACTIVITIES_KEY), null);
  assert.equal(localStorage.getItem(BETA_OUTBOX_KEY), null);
  assert.equal(localStorage.getItem(SECURITY_OUTBOX_KEY), null);
  assert.equal(localStorage.getItem(SECURITY_SENT_KEY), null);
  assert.equal(localStorage.getItem(PUSH_UNSUBSCRIBE_KEY), null);
  assert.equal(sessionStorage.length, 0);
  const storedPrefs = JSON.parse(localStorage.getItem(NOTIFICATION_PREFS_KEY) ?? "{}") as {
    enabled?: boolean;
  };
  assert.equal(storedPrefs.enabled, false, "notification preferences stay disabled on disk");
  assert.equal(prefs.getNotificationPreferences().enabled, false);
  assert.equal(liveActivities.getLiveActivityRecords().length, 0);
  console.log("ok - successful deletion disables alerts, ends Live Activities and clears local identifiers");

  // 4. App restart / update: a launch or preference sync does not re-subscribe,
  // and optional beta diagnostics stay off without recreating a beta ID.
  fetchMode = "success";
  const requestsBeforeLaunch = requests.length;
  await pushAlerts.initGameAlertsOnLaunch();
  await pushAlerts.syncNotificationPreferences();
  beta.trackAppOpen();
  beta.trackFeature("/scores");
  await new Promise((resolve) => setTimeout(resolve, 25));
  const launchRequests = requests.slice(requestsBeforeLaunch);
  assert.equal(
    launchRequests.some((request) => request.url.includes("/api/push/subscribe")),
    false,
    "restart or update does not re-subscribe notifications",
  );
  assert.equal(
    launchRequests.some((request) => request.url.includes("/api/beta/events")),
    false,
    "restart or update sends no beta event after deletion",
  );
  assert.equal(localStorage.getItem(BETA_INSTALL_ID_KEY), null);
  assert.equal(localStorage.getItem(BETA_CONSENT_KEY), null);
  assert.equal(localStorage.getItem(INSTALLATION_SECRET_KEY), null);
  assert.equal(JSON.parse(localStorage.getItem(NOTIFICATION_PREFS_KEY) ?? "{}").enabled, false);
  assert.equal(nativeCalls.endAll, 1, "no new Live Activity was started on launch");
  console.log("ok - restart and update do not recreate deleted subscriptions or diagnostics");

  // 5. An explicit second launch also stays idle.
  const beforeSecondLaunch = requests.length;
  await pushAlerts.initGameAlertsOnLaunch();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(
    requests.slice(beforeSecondLaunch).some((request) => request.url.includes("/api/push/subscribe")),
    false,
  );
  console.log("ok - repeated launch keeps alerts off");

  console.log("All client privacy deletion checks passed.");
} finally {
  localStorage.clear();
  sessionStorage.clear();
}
