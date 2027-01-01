import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  SECURITY_CHECKS,
  type SecurityFlagFinding,
  type SecurityFlagRequest,
  type SecurityPlatform,
} from "@shared/security";
import {
  SECURITY_CONSENT_VERSION,
  consentNeedsRenewal,
  isConsentOn,
  type ConsentRecord,
} from "@shared/privacy";
import { apiUrl } from "./apiBase";
import {
  findUnsentFindings,
  markFindingsSent,
  queueOutboxRequest,
  readOutbox,
  removeOutboxRequest,
  clearOutbox,
  type SecurityStorage,
} from "./securityOutbox";
import { getSecurityDeviceId } from "./installation";
import {
  SECURITY_SENT_STORAGE_KEY as SENT_KEY,
} from "./storageKeys";

/**
 * Device integrity checks and optional security reports.
 *
 * At launch the phone apps check for signs of a jailbreak, root access and an
 * attached debugger. These checks run on the device and never block the app.
 * Reporting a failed check to the server is OFF by default and requires an
 * explicit opt-in. When reporting is off, the app sends nothing and keeps no
 * pending reports. Turning the choice off clears any queued reports at once.
 *
 * The report identifier is a one-way hash derived from the installation secret,
 * not a phone, hardware or advertising identifier, and no weak random fallback
 * is ever used.
 */

export const SECURITY_CONSENT_STORAGE_KEY = "mac-security-consent-v1";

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
let launchStarted = false;
let flushing = false;
let onlineListenerAdded = false;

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

function readConsent(storage: SecurityStorage): boolean {
  try {
    return isConsentOn(storage.getItem(SECURITY_CONSENT_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function getSecurityReportConsent(): boolean {
  return readConsent(getStorage());
}

export function securityConsentNeedsRenewal(): boolean {
  const storage = getStorage();
  try {
    return consentNeedsRenewal(
      storage.getItem(SECURITY_CONSENT_STORAGE_KEY),
      SECURITY_CONSENT_VERSION,
    );
  } catch {
    return false;
  }
}

/**
 * Turn optional device security reports on or off. Off is the default and
 * also deletes queued reports and the local duplicate-suppression log.
 */
export function setSecurityReportConsent(enabled: boolean): void {
  const storage = getStorage();
  try {
    const record: ConsentRecord = {
      status: enabled ? "on" : "off",
      version: SECURITY_CONSENT_VERSION,
      updatedAt: new Date().toISOString(),
    };
    storage.setItem(SECURITY_CONSENT_STORAGE_KEY, JSON.stringify(record));
    if (!enabled) {
      clearOutbox(storage);
      storage.removeItem(SENT_KEY);
    }
  } catch {
    // Blocked storage leaves reporting off.
  }
}

function phonePlatform(): SecurityPlatform | null {
  const platform = Capacitor.getPlatform();
  return platform === "ios" || platform === "android" ? platform : null;
}

type PostOutcome = "sent" | "retry" | "drop";

/** Send one flag. A network error or server fault is retried; a bad body is not. */
async function postFlagRequest(request: SecurityFlagRequest): Promise<PostOutcome> {
  const storage = getStorage();
  if (!readConsent(storage)) return "drop";
  try {
    const response = await fetch(apiUrl("/api/security/flags"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...request, consentVersion: SECURITY_CONSENT_VERSION }),
    });
    if (response.ok) return "sent";
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      return "drop";
    }
    console.warn("The device security report was not saved. Status:", response.status);
    return "retry";
  } catch {
    console.warn("Could not send the device security report.");
    return "retry";
  }
}

/** Try every queued report from earlier launches. Stops at the first network fault. */
async function flushPendingFlags(storage: SecurityStorage): Promise<void> {
  if (flushing) return;
  if (!readConsent(storage)) {
    clearOutbox(storage);
    return;
  }
  flushing = true;
  try {
    const pending = readOutbox(storage);
    for (const request of pending) {
      if (!readConsent(storage)) {
        clearOutbox(storage);
        break;
      }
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

/**
 * Run the local checks once per launch. Reporting happens only while optional
 * security reporting is on. With reporting off, the checks run and nothing
 * leaves the device.
 */
export async function runSecurityChecksOnLaunch(): Promise<{ checksRan: boolean; reported: boolean }> {
  if (launchStarted) return { checksRan: false, reported: false };
  launchStarted = true;
  if (!Capacitor.isNativePlatform()) return { checksRan: false, reported: false };
  const platform = phonePlatform();
  if (!platform) return { checksRan: false, reported: false };
  const storage = getStorage();
  listenForOnline(storage);

  if (readConsent(storage)) await flushPendingFlags(storage);

  let result: NativeCheckResult | null = null;
  try {
    result = await SecurityChecks.check();
  } catch {
    console.warn("Device security checks could not run.");
  }

  const failed = result
    ? SECURITY_CHECKS.filter((check) => result?.[check] === true)
    : [];
  if (failed.length === 0 || !readConsent(storage)) {
    return { checksRan: true, reported: false };
  }

  // A one-way installation-derived ID. If secure hashing is unavailable,
  // nothing is reported rather than sending a weaker identifier.
  const deviceId = await getSecurityDeviceId();
  if (!deviceId) return { checksRan: true, reported: false };

  const detectedAt = new Date().toISOString();
  const findings: SecurityFlagFinding[] = failed.map((check) => ({ check, detectedAt }));
  const unsent = findUnsentFindings(storage, findings, Date.now());
  if (unsent.length === 0) return { checksRan: true, reported: false };

  const request: SecurityFlagRequest = {
    deviceId,
    platform,
    appVersion: APP_VERSION,
    debugBuild: result?.debugBuild === true,
    findings: unsent,
  };
  const outcome = await postFlagRequest(request);
  if (outcome === "sent") {
    markFindingsSent(storage, unsent, Date.now());
    return { checksRan: true, reported: true };
  }
  if (outcome === "retry" && readConsent(storage)) {
    queueOutboxRequest(storage, request);
  }
  return { checksRan: true, reported: false };
}

/** Test hook: allow another launch in the same process. */
export function resetSecurityChecksForTests(): void {
  launchStarted = false;
  flushing = false;
  onlineListenerAdded = false;
  memoryValues.clear();
}
