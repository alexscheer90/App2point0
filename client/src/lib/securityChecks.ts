import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  SECURITY_CHECKS,
  SECURITY_DEVICE_ID_KEY,
  type SecurityFlagFinding,
  type SecurityFlagRequest,
  type SecurityPlatform,
} from "@shared/security";
import { apiUrl } from "./apiBase";
import {
  findUnsentFindings,
  markFindingsSent,
  queueOutboxRequest,
  readOutbox,
  removeOutboxRequest,
  type SecurityStorage,
} from "./securityOutbox";

/**
 * Basic device checks for the phone apps.
 *
 * At launch the native shell checks for signs of a jailbreak (iPhone), root
 * access (Android) and an attached debugger. The check runs on the device.
 * When a check fails, the app sends a flag to the server with the time and the
 * random app device ID. When all checks pass, nothing is sent. The website
 * does not run these checks.
 *
 * The same failed check is sent at most once a day. A flag that cannot reach
 * the server waits in local storage and is tried again on the next launch and
 * when the connection returns. Nothing here blocks or changes the app.
 *
 * The checks are hints. They stop casual tampering, not an expert.
 */

interface NativeCheckResult {
  jailbreak?: boolean;
  root?: boolean;
  debugger?: boolean;
  debugBuild?: boolean;
}

interface NativeSecurityChecks {
  check(): Promise<NativeCheckResult>;
}

const SecurityChecks = registerPlugin<NativeSecurityChecks>("SecurityChecks");

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
let launchStarted = false;
let memoryDeviceId = "";
let flushing = false;
let onlineListenerAdded = false;

// Used when local storage is blocked, so one launch still dedupes and queues.
const memoryValues = new Map<string, string>();
const memoryStorage: SecurityStorage = {
  getItem: (key) => (memoryValues.has(key) ? memoryValues.get(key)! : null),
  setItem: (key, value) => {
    memoryValues.set(key, value);
  },
  removeItem: (key) => {
    memoryValues.delete(key);
  },
};

function getStorage(): SecurityStorage {
  try {
    const storage = window.localStorage;
    const probe = "mac-storage-check";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return memoryStorage;
  }
}

function createRandomId(): string {
  const cryptoApi = typeof window !== "undefined" ? window.crypto : undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The random ID for this app install. It is not a phone or advertising ID. */
function getDeviceId(storage: SecurityStorage): string {
  try {
    const existing = storage.getItem(SECURITY_DEVICE_ID_KEY);
    if (existing && DEVICE_ID_PATTERN.test(existing)) return existing;
    const created = createRandomId();
    storage.setItem(SECURITY_DEVICE_ID_KEY, created);
    return created;
  } catch {
    // Blocked storage: use one ID for this launch so the flag still has one.
    if (!memoryDeviceId) memoryDeviceId = createRandomId();
    return memoryDeviceId;
  }
}

function phonePlatform(): SecurityPlatform | null {
  const platform = Capacitor.getPlatform();
  return platform === "ios" || platform === "android" ? platform : null;
}

type PostOutcome = "sent" | "retry" | "drop";

/** Send one flag. A network error or server fault is retried; a bad body is not. */
async function postFlagRequest(request: SecurityFlagRequest): Promise<PostOutcome> {
  try {
    const response = await fetch(apiUrl("/api/security/flags"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    if (response.ok) return "sent";
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      return "drop";
    }
    console.warn("The device security flag was not saved. Status:", response.status);
    return "retry";
  } catch (error) {
    console.warn(
      "Could not send the device security flag:",
      error instanceof Error ? error.message : error,
    );
    return "retry";
  }
}

/** Try every queued flag from earlier launches. Stops at the first network fault. */
async function flushPendingFlags(storage: SecurityStorage): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const pending = readOutbox(storage);
    for (const request of pending) {
      const outcome = await postFlagRequest(request);
      if (outcome === "retry") break;
      removeOutboxRequest(storage, request);
      if (outcome === "sent") markFindingsSent(storage, request.findings, Date.now());
    }
  } finally {
    flushing = false;
  }
}

function listenForOnline(storage: SecurityStorage): void {
  if (onlineListenerAdded || typeof window === "undefined") return;
  onlineListenerAdded = true;
  window.addEventListener("online", () => {
    void flushPendingFlags(storage);
  });
}

/** Run the checks once per launch. A failed check sends one flag to the server. */
export async function runSecurityChecksOnLaunch(): Promise<void> {
  if (launchStarted) return;
  launchStarted = true;
  if (!Capacitor.isNativePlatform()) return;
  const platform = phonePlatform();
  if (!platform) return;
  const storage = getStorage();
  listenForOnline(storage);

  // Retry flags left from an earlier launch before running new checks.
  await flushPendingFlags(storage);

  let result: NativeCheckResult | null = null;
  try {
    result = await SecurityChecks.check();
  } catch (error) {
    console.warn(
      "Device security checks could not run:",
      error instanceof Error ? error.message : error,
    );
  }

  const failed = result
    ? SECURITY_CHECKS.filter((check) => result?.[check] === true)
    : [];
  if (failed.length === 0) return;

  const detectedAt = new Date().toISOString();
  const findings: SecurityFlagFinding[] = failed.map((check) => ({ check, detectedAt }));
  const unsent = findUnsentFindings(storage, findings, Date.now());
  if (unsent.length === 0) return;

  const request: SecurityFlagRequest = {
    deviceId: getDeviceId(storage),
    platform,
    appVersion: APP_VERSION,
    debugBuild: result?.debugBuild === true,
    findings: unsent,
  };
  const outcome = await postFlagRequest(request);
  if (outcome === "sent") {
    markFindingsSent(storage, unsent, Date.now());
  } else if (outcome === "retry") {
    queueOutboxRequest(storage, request);
  }
}
