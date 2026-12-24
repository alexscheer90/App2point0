import { Capacitor, registerPlugin } from "@capacitor/core";
import { SECURITY_CHECKS, SECURITY_DEVICE_ID_KEY, type SecurityPlatform } from "@shared/security";
import { apiUrl } from "./apiBase";

/**
 * Basic device checks for the phone apps.
 *
 * At launch the native shell checks for signs of a jailbreak (iPhone), root
 * access (Android) and an attached debugger. The check runs on the device.
 * When a check fails, the app sends a flag to the server with the time and the
 * random app device ID. When all checks pass, nothing is sent. The website
 * does not run these checks.
 *
 * The checks are hints. They stop casual tampering, not an expert.
 */

interface NativeCheckResult {
  jailbreak?: boolean;
  root?: boolean;
  debugger?: boolean;
}

interface NativeSecurityChecks {
  check(): Promise<NativeCheckResult>;
}

const SecurityChecks = registerPlugin<NativeSecurityChecks>("SecurityChecks");

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
const DEVICE_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
let launchStarted = false;
let memoryDeviceId = "";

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
function getDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(SECURITY_DEVICE_ID_KEY);
    if (existing && DEVICE_ID_PATTERN.test(existing)) return existing;
    const created = createRandomId();
    window.localStorage.setItem(SECURITY_DEVICE_ID_KEY, created);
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

/** Run the checks once per launch. A failed check sends one flag to the server. */
export async function runSecurityChecksOnLaunch(): Promise<void> {
  if (launchStarted) return;
  launchStarted = true;
  if (!Capacitor.isNativePlatform()) return;
  const platform = phonePlatform();
  if (!platform) return;

  let result: NativeCheckResult;
  try {
    result = await SecurityChecks.check();
  } catch (error) {
    console.warn(
      "Device security checks could not run:",
      error instanceof Error ? error.message : error,
    );
    return;
  }

  const failed = SECURITY_CHECKS.filter((check) => result?.[check] === true);
  if (failed.length === 0) return;

  const detectedAt = new Date().toISOString();
  try {
    const response = await fetch(apiUrl("/api/security/flags"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: getDeviceId(),
        platform,
        appVersion: APP_VERSION,
        findings: failed.map((check) => ({ check, detectedAt })),
      }),
    });
    if (!response.ok) {
      console.warn("The device security flag was not saved. Status:", response.status);
    }
  } catch (error) {
    console.warn(
      "Could not send the device security flag:",
      error instanceof Error ? error.message : error,
    );
  }
}
