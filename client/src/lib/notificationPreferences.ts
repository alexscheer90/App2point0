import { useSyncExternalStore } from "react";
import {
  DEFAULT_NOTIFICATION_TIME_ZONE,
  NOTIFICATION_MAX_EVENTS,
  createDefaultNotificationPreferences,
  isValidTimeZone,
  migrateLegacyNotificationPreferences,
  normalizeNotificationPreferences,
  type NotificationPreferences,
} from "@shared/notifications";
import {
  FOLLOWING_STORAGE_KEY,
  GAME_ALERTS_STORAGE_KEY,
  NOTIFICATION_PREFERENCES_STORAGE_KEY,
} from "./storageKeys";
import { getFavoriteSchoolId } from "./favoriteSchool";
import { getFollowing } from "../hooks/useFollowing";

export type { NotificationPreferences } from "@shared/notifications";

/**
 * Reader notification choices on this device.
 *
 * Preferences live in local storage, so they survive sessions and app updates
 * without an account. While notifications are on, pushAlerts.ts sends a copy
 * to the server with the device push registration. The old 2.0.x game-alert
 * key is read once and migrated: existing beta testers keep game-start alerts,
 * and every new 2.1.0 category starts off.
 */

const STORAGE_KEY = NOTIFICATION_PREFERENCES_STORAGE_KEY;

export function getNotificationTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && isValidTimeZone(zone)) return zone;
  } catch {
    // Use the shared default when the runtime has no time zone support.
  }
  return DEFAULT_NOTIFICATION_TIME_ZONE;
}

function defaultPreferences(): NotificationPreferences {
  const prefs = createDefaultNotificationPreferences();
  prefs.quietHours.timeZone = getNotificationTimeZone();
  return prefs;
}

/** Schools followed by the reader, including the favorite school. */
export function getFollowedSchoolIds(): string[] {
  const following = getFollowing();
  const schools = [...following.schools];
  const favorite = getFavoriteSchoolId();
  if (favorite && !schools.includes(favorite)) schools.push(favorite);
  return Array.from(new Set(schools.filter(Boolean)));
}

function readLegacyGameAlerts(): { enabled: boolean; schools: string[]; timeZone: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(GAME_ALERTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { enabled?: boolean; platform?: string };
    return {
      enabled: parsed?.enabled === true,
      schools: getFollowedSchoolIds(),
      timeZone: getNotificationTimeZone(),
    };
  } catch {
    return null;
  }
}

function readStored(): NotificationPreferences {
  if (typeof window === "undefined") return defaultPreferences();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const prefs = normalizeNotificationPreferences(parsed);
      // Keep an invalid or old default time zone in step with this device.
      if (!parsed || typeof parsed !== "object" || !(parsed as { quietHours?: unknown }).quietHours) {
        prefs.quietHours.timeZone = getNotificationTimeZone();
      }
      return prefs;
    }
    const legacy = readLegacyGameAlerts();
    const migrated = legacy
      ? migrateLegacyNotificationPreferences(legacy)
      : defaultPreferences();
    // Store the migrated copy once so later launches do not need the old key.
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    } catch {
      // Blocked storage keeps the migrated copy in memory for this session.
    }
    return migrated;
  } catch {
    return defaultPreferences();
  }
}

let current: NotificationPreferences = readStored();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function persist(next: NotificationPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked storage must not break Settings.
  }
}

export function getNotificationPreferences(): NotificationPreferences {
  return current;
}

const SERVER_SNAPSHOT: NotificationPreferences = defaultPreferences();

/** The current preferences, with a re-render when they change. */
export function useNotificationPreferences(): NotificationPreferences {
  return useSyncExternalStore(
    subscribeNotificationPreferences,
    () => current,
    () => SERVER_SNAPSHOT,
  );
}

export function saveNotificationPreferences(
  next: NotificationPreferences,
): NotificationPreferences {
  const normalized = normalizeNotificationPreferences(next);
  current = normalized;
  persist(normalized);
  emit();
  return normalized;
}

/**
 * Update preferences by patch or updater. Nested category, scope and quiet
 * hour objects merge with the current values, so a caller can send only the
 * field it changed.
 */
export function updateNotificationPreferences(
  updater: Partial<NotificationPreferences> | ((current: NotificationPreferences) => NotificationPreferences),
): NotificationPreferences {
  if (typeof updater === "function") {
    return saveNotificationPreferences(updater(current));
  }
  const patch = updater;
  const next: NotificationPreferences = {
    ...current,
    ...patch,
    version: 1,
    categories: { ...current.categories, ...(patch.categories ?? {}) },
    scope: { ...current.scope, ...(patch.scope ?? {}) },
    quietHours: { ...current.quietHours, ...(patch.quietHours ?? {}) },
  };
  return saveNotificationPreferences(next);
}

export function subscribeNotificationPreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Add or remove one specific game from notification scope. */
export function toggleNotificationEvent(gameId: string, enabled?: boolean): boolean {
  const id = gameId.trim().slice(0, 128);
  if (!id) return false;
  const existing = current.scope.events.includes(id);
  const nextEnabled = enabled ?? !existing;
  const events = nextEnabled
    ? Array.from(new Set([...current.scope.events, id])).slice(-NOTIFICATION_MAX_EVENTS)
    : current.scope.events.filter((value) => value !== id);
  updateNotificationPreferences({ scope: { ...current.scope, events } });
  return nextEnabled;
}

/**
 * The preference copy sent to the server. Followed and favorite schools are
 * merged when the reader keeps "followed teams" in scope. Stored local
 * preferences keep only explicit school picks, so changing My Teams later
 * updates the server copy without leaving old schools behind.
 */
export function getServerNotificationPreferences(
  preferences: NotificationPreferences = current,
): NotificationPreferences {
  const normalized = normalizeNotificationPreferences(preferences);
  const schools = [...normalized.scope.schools];
  if (normalized.scope.includeFollowed) {
    for (const id of getFollowedSchoolIds()) {
      if (!schools.includes(id)) schools.push(id);
    }
  }
  return {
    ...normalized,
    scope: {
      ...normalized.scope,
      schools: schools.slice(0, 60),
    },
  };
}

/** Why notifications cannot be turned on yet, or null when the scope is valid. */
export function notificationScopeProblem(
  preferences: NotificationPreferences = current,
): string | null {
  if (!Object.values(preferences.categories).some(Boolean)) {
    return "Choose at least one notification type first.";
  }
  const server = getServerNotificationPreferences({ ...preferences, enabled: true });
  if (
    server.scope.schools.length === 0 &&
    !server.scope.conferenceWide &&
    server.scope.events.length === 0 &&
    !server.categories.conference_news
  ) {
    return "Follow or pick a school, turn on conference-wide coverage, follow a specific game, or choose conference news first.";
  }
  return null;
}

/** Re-read local storage when another tab changes a preference or team list. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== FOLLOWING_STORAGE_KEY) return;
    current = readStored();
    emit();
  });
}
