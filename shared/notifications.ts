/**
 * Notification preferences and matching rules shared by the app and server.
 *
 * A reader keeps these preferences on the device. The device sends a copy to
 * the server with its push registration while notifications are on. There is
 * no account: the server stores the push address and this preference object.
 */

export const NOTIFICATION_CATEGORY_IDS = [
  "team_news",
  "conference_news",
  "national_news",
  "game_reminders",
  "game_start",
  "live_scores",
  "period_updates",
  "final_scores",
  "schedule_changes",
  "championship_updates",
  "podcasts_videos",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORY_IDS)[number];

export interface NotificationCategoryInfo {
  id: NotificationCategory;
  label: string;
  description: string;
  /** True for categories added in 2.1.0. They start off for every reader. */
  newIn210: boolean;
}

export const NOTIFICATION_CATEGORIES: NotificationCategoryInfo[] = [
  {
    id: "team_news",
    label: "Team and school news",
    description: "New stories from the schools you pick.",
    newIn210: true,
  },
  {
    id: "conference_news",
    label: "Conference news",
    description: "Conference-wide stories and announcements.",
    newIn210: true,
  },
  {
    id: "national_news",
    label: "National media coverage",
    description: "National stories about your schools.",
    newIn210: true,
  },
  {
    id: "game_reminders",
    label: "Upcoming game reminders",
    description: "A reminder before a game starts.",
    newIn210: true,
  },
  {
    id: "game_start",
    label: "Game start",
    description: "When a game is confirmed underway by a live score feed.",
    newIn210: false,
  },
  {
    id: "live_scores",
    label: "Live score changes",
    description: "Score changes from verified live data.",
    newIn210: true,
  },
  {
    id: "period_updates",
    label: "Period, quarter, half or set updates",
    description: "Changes of quarter, half, inning, period or set.",
    newIn210: true,
  },
  {
    id: "final_scores",
    label: "Final scores",
    description: "The verified final result.",
    newIn210: true,
  },
  {
    id: "schedule_changes",
    label: "Schedule changes and cancellations",
    description: "Postponed, delayed, suspended or canceled games.",
    newIn210: true,
  },
  {
    id: "championship_updates",
    label: "Championship updates",
    description: "Official championship and standings updates.",
    newIn210: true,
  },
  {
    id: "podcasts_videos",
    label: "Podcast and media releases",
    description: "New podcast episodes and MAC video highlights.",
    newIn210: true,
  },
];

export const NOTIFICATION_FREQUENCIES = ["low", "balanced", "high"] as const;
export type NotificationFrequency = (typeof NOTIFICATION_FREQUENCIES)[number];

export interface NotificationFrequencyInfo {
  id: NotificationFrequency;
  label: string;
  description: string;
  maxPerHour: number;
  minGapMinutes: number;
}

export const NOTIFICATION_FREQUENCY_INFO: Record<NotificationFrequency, NotificationFrequencyInfo> = {
  low: {
    id: "low",
    label: "Low",
    description: "Important moments only. At most 4 alerts an hour.",
    maxPerHour: 4,
    minGapMinutes: 15,
  },
  balanced: {
    id: "balanced",
    label: "Balanced",
    description: "Score changes and key moments. At most 10 alerts an hour.",
    maxPerHour: 10,
    minGapMinutes: 5,
  },
  high: {
    id: "high",
    label: "High",
    description: "Frequent score updates. At most 20 alerts an hour.",
    maxPerHour: 20,
    minGapMinutes: 1,
  },
};

export interface NotificationQuietHours {
  enabled: boolean;
  /** Local time in HH:MM, 24-hour clock. */
  start: string;
  /** Local time in HH:MM, 24-hour clock. */
  end: string;
  /** IANA time zone name, for example America/New_York. */
  timeZone: string;
}

export interface NotificationScope {
  /** Schools picked in notification settings. These are stored on the server. */
  schools: string[];
  /** Empty means every sport. */
  sports: string[];
  /** Keep the followed and favorite schools in scope when they change. */
  includeFollowed: boolean;
  /** Get conference-wide coverage. */
  conferenceWide: boolean;
  /** Specific game ids to follow for notifications. */
  events: string[];
}

export interface NotificationPreferences {
  version: 1;
  /** Master switch. No alerts are sent while this is false. */
  enabled: boolean;
  categories: Record<NotificationCategory, boolean>;
  scope: NotificationScope;
  frequency: NotificationFrequency;
  quietHours: NotificationQuietHours;
}

export interface NotificationEvent {
  /** Stable id for duplicate protection, for example game:123:final. */
  key: string;
  category: NotificationCategory;
  title: string;
  body: string;
  /** In-app route or https article link. */
  url: string;
  /** Stable tag so a newer update replaces the same notification. */
  tag: string;
  schoolIds: string[];
  sportId?: string;
  gameId?: string;
  /** ISO time of the underlying source event. */
  occurredAt?: string;
}

export interface NotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  category?: NotificationCategory | "test";
  gameId?: string;
  schoolId?: string;
  eventKey?: string;
}

export const DEFAULT_NOTIFICATION_TIME_ZONE = "America/New_York";
export const NOTIFICATION_MAX_SCHOOLS = 60;
export const NOTIFICATION_MAX_SPORTS = 30;
export const NOTIFICATION_MAX_EVENTS = 50;

const DEFAULT_QUIET_HOURS: NotificationQuietHours = {
  enabled: false,
  start: "22:00",
  end: "07:00",
  timeZone: DEFAULT_NOTIFICATION_TIME_ZONE,
};

export function defaultNotificationCategories(): Record<NotificationCategory, boolean> {
  // Only the original game-start alert exists before 2.1.0. Every category
  // added in 2.1.0 starts off and must be chosen by the reader.
  return {
    team_news: false,
    conference_news: false,
    national_news: false,
    game_reminders: false,
    game_start: true,
    live_scores: false,
    period_updates: false,
    final_scores: false,
    schedule_changes: false,
    championship_updates: false,
    podcasts_videos: false,
  };
}

export function createDefaultNotificationPreferences(): NotificationPreferences {
  return {
    version: 1,
    enabled: false,
    categories: defaultNotificationCategories(),
    scope: {
      schools: [],
      sports: [],
      includeFollowed: true,
      conferenceWide: false,
      events: [],
    },
    frequency: "balanced",
    quietHours: { ...DEFAULT_QUIET_HOURS },
  };
}

function cleanList(value: unknown, maxItems: number, maxLength = 64): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, maxLength))
        .filter(Boolean),
    ),
  ).slice(0, maxItems);
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function isValidClockTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function cleanClockTime(value: unknown, fallback: string): string {
  return typeof value === "string" && isValidClockTime(value.trim()) ? value.trim() : fallback;
}

function cleanTimeZone(value: unknown): string {
  if (typeof value === "string" && value.trim() && isValidTimeZone(value.trim())) {
    return value.trim().slice(0, 64);
  }
  return DEFAULT_NOTIFICATION_TIME_ZONE;
}

/**
 * Accept saved or server-sent partial data and return a complete, safe
 * preference object. Unknown category names are ignored; missing categories
 * keep their opt-in default. Old data cannot turn on a category by accident.
 */
export function normalizeNotificationPreferences(input: unknown): NotificationPreferences {
  const defaults = createDefaultNotificationPreferences();
  if (!input || typeof input !== "object") return defaults;
  const raw = input as Record<string, unknown>;
  const enabled = raw.enabled === true;

  const categories = { ...defaults.categories };
  if (raw.categories && typeof raw.categories === "object") {
    const saved = raw.categories as Record<string, unknown>;
    for (const id of NOTIFICATION_CATEGORY_IDS) {
      if (typeof saved[id] === "boolean") {
        // 2.1.0 categories are opt-in: only an explicit true turns one on.
        categories[id] = saved[id] === true;
      }
    }
  }

  const rawScope =
    raw.scope && typeof raw.scope === "object" ? (raw.scope as Record<string, unknown>) : {};
  const scope: NotificationScope = {
    schools: cleanList(rawScope.schools, NOTIFICATION_MAX_SCHOOLS),
    sports: cleanList(rawScope.sports, NOTIFICATION_MAX_SPORTS, 32),
    includeFollowed: rawScope.includeFollowed !== false,
    conferenceWide: rawScope.conferenceWide === true,
    events: cleanList(rawScope.events, NOTIFICATION_MAX_EVENTS, 128),
  };

  const frequency: NotificationFrequency = (NOTIFICATION_FREQUENCIES as readonly string[]).includes(
    raw.frequency as string,
  )
    ? (raw.frequency as NotificationFrequency)
    : defaults.frequency;

  const rawQuiet =
    raw.quietHours && typeof raw.quietHours === "object"
      ? (raw.quietHours as Record<string, unknown>)
      : {};
  const quietHours: NotificationQuietHours = {
    enabled: rawQuiet.enabled === true,
    start: cleanClockTime(rawQuiet.start, defaults.quietHours.start),
    end: cleanClockTime(rawQuiet.end, defaults.quietHours.end),
    timeZone: cleanTimeZone(rawQuiet.timeZone),
  };

  return {
    version: 1,
    enabled,
    categories,
    scope,
    frequency,
    quietHours,
  };
}

/**
 * Preferences for a device saved by 2.0.x, which had one game-start toggle
 * and a list of followed schools. Existing game-start behavior is kept, and
 * every new 2.1.0 category stays off until the reader turns it on.
 */
export function migrateLegacyNotificationPreferences(
  legacy: { enabled?: boolean; schools?: string[]; timeZone?: string } | null | undefined,
): NotificationPreferences {
  const prefs = createDefaultNotificationPreferences();
  const schools = cleanList(legacy?.schools ?? [], NOTIFICATION_MAX_SCHOOLS);
  prefs.scope.schools = schools;
  prefs.scope.includeFollowed = true;
  prefs.quietHours.timeZone = cleanTimeZone(legacy?.timeZone);
  if (legacy?.enabled === true) {
    prefs.enabled = true;
    prefs.categories.game_start = true;
  }
  return prefs;
}

/**
 * Server-side upgrade for an old subscription record that has only `schools`.
 * Stored subscriptions always mean "alerts are on".
 */
export function preferencesForSubscription(
  preferences: unknown,
  legacySchools: string[] | undefined,
): NotificationPreferences {
  if (preferences && typeof preferences === "object") {
    return normalizeNotificationPreferences(preferences);
  }
  const migrated = migrateLegacyNotificationPreferences({
    enabled: true,
    schools: legacySchools ?? [],
  });
  // The old server only knew the explicit schools in the record.
  migrated.scope.includeFollowed = false;
  return migrated;
}

/** True when a category is on and the event is in the reader's chosen scope. */
export function notificationEventMatches(
  preferences: NotificationPreferences,
  event: Pick<NotificationEvent, "category" | "schoolIds" | "sportId" | "gameId">,
): boolean {
  if (!preferences.enabled) return false;
  if (!preferences.categories[event.category]) return false;

  const { scope } = preferences;

  // A specific event follow works even when the school or sport is not in
  // the other filters. The category must still be on.
  if (event.gameId && scope.events.includes(event.gameId)) return true;

  const sportAllowed =
    scope.sports.length === 0 ||
    !event.sportId ||
    scope.sports.includes(event.sportId);
  if (!sportAllowed) return false;

  // Conference-wide news is its own category. It does not need a school pick.
  if (event.category === "conference_news") return true;

  if (scope.conferenceWide) return true;
  if (event.schoolIds.length === 0) return false;
  const picked = new Set(scope.schools);
  return event.schoolIds.some((id) => picked.has(id));
}

function zonedMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

function clockMinutes(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

/** True when local time is inside quiet hours. Handles ranges across midnight. */
export function isWithinQuietHours(
  preferences: NotificationPreferences,
  date: Date = new Date(),
): boolean {
  const quiet = preferences.quietHours;
  if (!quiet.enabled) return false;
  const zone = isValidTimeZone(quiet.timeZone) ? quiet.timeZone : DEFAULT_NOTIFICATION_TIME_ZONE;
  const start = clockMinutes(cleanClockTime(quiet.start, DEFAULT_QUIET_HOURS.start));
  const end = clockMinutes(cleanClockTime(quiet.end, DEFAULT_QUIET_HOURS.end));
  if (start === end) return false;
  let current: number;
  try {
    current = zonedMinutes(date, zone);
  } catch {
    return false;
  }
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}

export interface DeliveryHistoryEntry {
  sentAt: number;
  category?: NotificationCategory;
}

export interface DeliveryLimitDecision {
  allowed: boolean;
  reason?: "rate_limited" | "category_gap";
}

/**
 * Frequency check shared by the server and tests. Only successful sends count
 * toward the hourly cap. A short gap between two alerts of one category stops
 * a fast score feed from flooding a phone.
 */
export function checkNotificationFrequency(
  preferences: NotificationPreferences,
  history: DeliveryHistoryEntry[],
  category: NotificationCategory,
  now: number = Date.now(),
): DeliveryLimitDecision {
  const info = NOTIFICATION_FREQUENCY_INFO[preferences.frequency] ?? NOTIFICATION_FREQUENCY_INFO.balanced;
  const hourAgo = now - 60 * 60 * 1000;
  const sentThisHour = history.filter((entry) => entry.sentAt >= hourAgo).length;
  if (sentThisHour >= info.maxPerHour) return { allowed: false, reason: "rate_limited" };

  const lastSameCategory = history
    .filter((entry) => entry.category === category && entry.sentAt >= hourAgo)
    .reduce((latest, entry) => Math.max(latest, entry.sentAt), 0);
  if (lastSameCategory > 0 && now - lastSameCategory < info.minGapMinutes * 60 * 1000) {
    return { allowed: false, reason: "category_gap" };
  }
  return { allowed: true };
}

/** Old alerts should not go out after a deploy or a long outage. */
export const NOTIFICATION_MAX_AGE_MS: Record<NotificationCategory, number> = {
  team_news: 24 * 60 * 60 * 1000,
  conference_news: 24 * 60 * 60 * 1000,
  national_news: 24 * 60 * 60 * 1000,
  game_reminders: 20 * 60 * 1000,
  game_start: 20 * 60 * 1000,
  live_scores: 15 * 60 * 1000,
  period_updates: 15 * 60 * 1000,
  final_scores: 60 * 60 * 1000,
  schedule_changes: 6 * 60 * 60 * 1000,
  championship_updates: 24 * 60 * 60 * 1000,
  podcasts_videos: 48 * 60 * 60 * 1000,
};

export function isNotificationEventFresh(
  event: Pick<NotificationEvent, "category" | "occurredAt">,
  now: number = Date.now(),
  deployedAt: number = 0,
): boolean {
  const occurred = event.occurredAt ? Date.parse(event.occurredAt) : Number.NaN;
  if (!Number.isFinite(occurred)) return false;
  const maxAge = NOTIFICATION_MAX_AGE_MS[event.category] ?? 60 * 60 * 1000;
  if (now - occurred > maxAge) return false;
  // A tiny clock difference is allowed, but a source time far in the future is bad data.
  if (occurred - now > 5 * 60 * 1000) return false;
  // A deployment must not replay events that happened before it started.
  if (deployedAt > 0 && occurred < deployedAt - 60 * 1000) return false;
  return true;
}

/** Stable tag so repeated updates for one game/category replace each other. */
export function notificationTag(category: NotificationCategory, key: string): string {
  const safe = key.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 120);
  return `${category}-${safe}`;
}

export function allowedNotificationAppPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.length > 2048 || value.includes("#")) return false;
  if (/^\/news\/article\?(?:[^#]*&)?url=/.test(value)) {
    try {
      const parsed = new URL(value, "https://mobile-maction.invalid");
      const url = parsed.searchParams.get("url") ?? "";
      return /^https?:\/\//i.test(url) && url.length <= 2048;
    } catch {
      return false;
    }
  }
  return [
    /^\/games\/[^/?#]+(?:\?[^#]*)?$/,
    /^\/schools\/[^/?#]+(?:\?[^#]*)?$/,
    /^\/podcasts\/[^/?#]+(?:\?[^#]*)?$/,
    /^\/podcast(?:\?[^#]*)?$/,
    /^\/podcasts(?:\?[^#]*)?$/,
    /^\/highlights\/[^/?#]+(?:\?[^#]*)?$/,
    /^\/highlights(?:\?[^#]*)?$/,
    /^\/blogs\/[^/?#]+\/[^/?#]+(?:\?[^#]*)?$/,
    /^\/scenarios(?:\?[^#]*)?$/,
    /^\/championships(?:\?[^#]*)?$/,
    /^\/news(?:\?[^#]*)?$/,
    /^\/scores(?:\?[^#]*)?$/,
    /^\/standings(?:\?[^#]*)?$/,
    /^\/settings(?:\?[^#]*)?$/,
  ].some((pattern) => pattern.test(value));
}

/** Safe URL for a notification: in-app route, or an https article link. */
export function notificationUrlFor(event: Pick<NotificationEvent, "category" | "url" | "gameId">): string {
  if (event.url && allowedNotificationAppPath(event.url)) return event.url;
  if (event.url && /^https?:\/\//i.test(event.url)) {
    if (event.category === "team_news" || event.category === "conference_news" || event.category === "national_news") {
      return `/news/article?url=${encodeURIComponent(event.url)}`;
    }
    return event.url;
  }
  if (event.gameId) return `/games/${encodeURIComponent(event.gameId)}`;
  switch (event.category) {
    case "podcasts_videos":
      return "/podcasts";
    case "championship_updates":
      return "/championships";
    case "schedule_changes":
    case "live_scores":
    case "period_updates":
    case "final_scores":
    case "game_reminders":
    case "game_start":
      return "/scores";
    default:
      return "/news";
  }
}
