import { apiUrl } from "./apiBase";
import {
  BETA_DIAGNOSTICS_STORAGE_KEY,
  BETA_INSTALL_ID_STORAGE_KEY,
  BOTTOM_TABS_STORAGE_KEY,
  FAVORITE_SCHOOL_STORAGE_KEY,
  FOLLOWING_STORAGE_KEY,
  GAME_ALERTS_STORAGE_KEY,
  GAME_PUSH_TOKEN_STORAGE_KEY,
  LIVE_ACTIVITIES_STORAGE_KEY,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
  SECURITY_OUTBOX_STORAGE_KEY,
  SECURITY_SENT_STORAGE_KEY,
} from "./storageKeys";
import {
  INSTALLATION_SECRET_STORAGE_KEY,
  clearInstallationSecret,
  getInstallationSecret,
} from "./installation";
import { getLiveActivityRecords, stopAllFollowingGames } from "./liveActivities";
import { disableGameAlerts } from "./pushAlerts";
import type {
  InstallationDeletionRequest,
  InstallationDeletionResponse,
} from "@shared/privacy";
import { BETA_CONSENT_VERSION, SECURITY_CONSENT_VERSION } from "@shared/privacy";

/**
 * Local privacy controls used by the Privacy Center.
 *
 * Each action is separate: clearing cached athletic content does not reset
 * personalization, and neither one claims to delete server-held data. Server
 * deletion uses the installation secret and reports exactly what the server
 * removed.
 */

export const BETA_OUTBOX_STORAGE_KEY = "mac-beta-outbox-v1";
export const SECURITY_CONSENT_STORAGE_KEY = "mac-security-consent-v1";
export const LIVE_ACTIVITY_DISCLOSURE_STORAGE_KEY = "mac-live-activity-disclosure-v1";
export const PUSH_UNSUBSCRIBE_PENDING_KEY = "mac-push-unsubscribe-pending-v1";

export interface LocalPreferenceCategory {
  key: string;
  label: string;
  present: boolean;
  detail: string;
}

function storageKeys(): string[] {
  try {
    if (typeof window === "undefined") return [];
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

function read(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Blocked storage.
  }
}

/** Lists the locally stored preference and identifier categories on this device. */
export function listLocalPreferenceCategories(): LocalPreferenceCategory[] {
  const keys = storageKeys();
  const hasPrefix = (prefix: string) => keys.some((key) => key.startsWith(prefix));
  const categories: Array<Omit<LocalPreferenceCategory, "present" | "detail"> & { describe: () => string }> = [
    {
      key: FAVORITE_SCHOOL_STORAGE_KEY,
      label: "Favorite school",
      describe: () => (read(FAVORITE_SCHOOL_STORAGE_KEY) ? "Saved on this device." : "Not set."),
    },
    {
      key: FOLLOWING_STORAGE_KEY,
      label: "Followed schools, sports and team filter",
      describe: () => (read(FOLLOWING_STORAGE_KEY) ? "Saved on this device." : "Not set."),
    },
    {
      key: BOTTOM_TABS_STORAGE_KEY,
      label: "Bottom bar shortcuts",
      describe: () => (read(BOTTOM_TABS_STORAGE_KEY) ? "Saved on this device." : "Default shortcuts."),
    },
    {
      key: NOTIFICATION_PREFERENCES_STORAGE_KEY,
      label: "Notification preferences",
      describe: () =>
        read(NOTIFICATION_PREFERENCES_STORAGE_KEY)
          ? "Alert types, teams, games, frequency and quiet hours are stored on this device."
          : "Default preferences.",
    },
    {
      key: `${LIVE_ACTIVITIES_STORAGE_KEY}`,
      label: "Followed Live Activities",
      describe: () => {
        const records = getLiveActivityRecords();
        return records.length > 0
          ? `${records.length} followed game${records.length === 1 ? "" : "s"} saved on this device with their local credentials.`
          : "None.";
      },
    },
    {
      key: GAME_PUSH_TOKEN_STORAGE_KEY,
      label: "Notification device token (phone apps)",
      describe: () => (read(GAME_PUSH_TOKEN_STORAGE_KEY) ? "Cached on this device." : "Not stored."),
    },
    {
      key: BETA_DIAGNOSTICS_STORAGE_KEY,
      label: "Optional beta diagnostics consent",
      describe: () => {
        const raw = read(BETA_DIAGNOSTICS_STORAGE_KEY);
        if (!raw) return "Off. No beta ID is stored.";
        if (raw === "on" || raw.includes('"on"')) {
          return `On. Consent disclosure version ${BETA_CONSENT_VERSION}.`;
        }
        return "Off.";
      },
    },
    {
      key: INSTALLATION_SECRET_STORAGE_KEY,
      label: "Installation secret (for server data deletion)",
      describe: () => (read(INSTALLATION_SECRET_STORAGE_KEY) ? "Stored on this device only." : "Not created."),
    },
    {
      key: SECURITY_CONSENT_STORAGE_KEY,
      label: "Optional device security reports consent",
      describe: () => {
        const raw = read(SECURITY_CONSENT_STORAGE_KEY);
        if (raw && (raw === "on" || raw.includes('"on"'))) {
          return `On. Consent disclosure version ${SECURITY_CONSENT_VERSION}.`;
        }
        return "Off. Security checks still run on the device.";
      },
    },
    {
      key: "mac-cache:",
      label: "Cached athletic content",
      describe: () =>
        hasPrefix("mac-cache:")
          ? "Scores, schedules, standings, news and other public content are cached on this device."
          : "No cached content.",
    },
  ];
  return categories.map(({ describe, ...category }) => ({
    ...category,
    present: hasPrefix(category.key.replace(/^mac-cache:$/, "mac-cache:")) ||
      keys.includes(category.key) ||
      (category.key === "mac-cache:" && hasPrefix("mac-cache:")),
    detail: describe(),
  }));
}

/** Remove cached athletic content from local and session storage. Returns entries removed. */
export function clearCachedContent(): number {
  if (typeof window === "undefined") return 0;
  let removed = 0;
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const keys: string[] = [];
      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index);
        if (key && key.startsWith("mac-cache:")) keys.push(key);
      }
      for (const key of keys) {
        store.removeItem(key);
        removed += 1;
      }
    } catch {
      // Storage can be blocked.
    }
  }
  return removed;
}

/**
 * Reset personalization only: favorite school, followed teams, team filter,
 * bottom bar shortcuts and saved #MSCnarios sport choices. Notification
 * subscriptions, beta consent and security consent stay as they are.
 */
export function resetPersonalizationPreferences(): void {
  if (typeof window === "undefined") return;
  const keys = storageKeys();
  for (const key of keys) {
    const isPersonalization =
      key === FAVORITE_SCHOOL_STORAGE_KEY ||
      key === FOLLOWING_STORAGE_KEY ||
      key === BOTTOM_TABS_STORAGE_KEY ||
      /^mac-scenario.*-v\d+$/i.test(key);
    if (isPersonalization) remove(key);
  }
}

/** Remove local credentials and pending queues after an authorized server deletion. */
export function clearLocalIdentifiersAfterDeletion(): void {
  clearInstallationSecret();
  for (const key of [
    GAME_ALERTS_STORAGE_KEY,
    BETA_INSTALL_ID_STORAGE_KEY,
    BETA_OUTBOX_STORAGE_KEY,
    SECURITY_OUTBOX_STORAGE_KEY,
    SECURITY_SENT_STORAGE_KEY,
    LIVE_ACTIVITIES_STORAGE_KEY,
    GAME_PUSH_TOKEN_STORAGE_KEY,
    PUSH_UNSUBSCRIBE_PENDING_KEY,
  ]) {
    remove(key);
  }
  // Consent stays off after deletion; the user must opt in again to resume.
  try {
    if (read(BETA_DIAGNOSTICS_STORAGE_KEY)) remove(BETA_DIAGNOSTICS_STORAGE_KEY);
    if (read(SECURITY_CONSENT_STORAGE_KEY)) remove(SECURITY_CONSENT_STORAGE_KEY);
  } catch {
    // Ignore.
  }
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.clear();
    } catch {
      // Ignore.
    }
  }
}

export function buildDeletionRequest(): InstallationDeletionRequest | null {
  const installationSecret = getInstallationSecret();
  if (!installationSecret) return null;
  const betaInstallId = read(BETA_INSTALL_ID_STORAGE_KEY)?.trim();
  const activities = getLiveActivityRecords()
    .filter((record) => record.activitySecret)
    .map((record) => ({
      activityId: record.activityId,
      activitySecret: record.activitySecret as string,
    }));
  return {
    installationSecret,
    ...(betaInstallId ? { betaInstallId } : {}),
    ...(activities.length > 0 ? { activities } : {}),
  };
}

export type DeletionOutcome =
  | { status: "deleted"; deleted: InstallationDeletionResponse["deleted"] }
  | { status: "pending"; message: string }
  | { status: "unavailable"; message: string };

/**
 * Ask the server to delete this installation's rows. Local credentials are
 * removed only after the server confirms. A network fault or server error
 * reports a pending state and keeps the credentials so the user can retry.
 */
export async function requestServerDeletion(): Promise<DeletionOutcome> {
  const body = buildDeletionRequest();
  if (!body) {
    return {
      status: "unavailable",
      message: "This device has no installation credential, so there is no server data to match.",
    };
  }
  try {
    const response = await fetch(apiUrl("/api/privacy/delete"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const payload = (await response.json().catch(() => null)) as
      | (InstallationDeletionResponse & { error?: string; retryable?: boolean })
      | null;
    if (!response.ok || !payload?.ok) {
      const message =
        payload?.error || "The server could not complete the deletion right now.";
      if (response.status >= 500 || response.status === 429) {
        return { status: "pending", message };
      }
      return { status: "unavailable", message };
    }
    // Stop all automatic notification and Live Activity sync on this device
    // before removing the local credentials. Even a stale request that still
    // carries the old installation key is blocked by the server marker.
    await disableGameAlerts().catch(() => {});
    await stopAllFollowingGames().catch(() => {});
    clearLocalIdentifiersAfterDeletion();
    return { status: "deleted", deleted: payload.deleted };
  } catch {
    return {
      status: "pending",
      message:
        "The server could not be reached. No server data was deleted and your device kept its credential. Try again when you are online.",
    };
  }
}
