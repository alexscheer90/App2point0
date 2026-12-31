import {
  NOTIFICATION_CATEGORY_IDS,
  normalizeNotificationPreferences,
  type NotificationCategory,
} from "@shared/notifications";
import { dbAll, dbGet } from "../lib/sqliteDb";
import { getBetaMetrics } from "./betaMonitorStore";
import { getLiveActivityStats } from "./liveActivityStore";

/**
 * Aggregate engagement and delivery reporting for the admin diagnostics view.
 *
 * Uses only data already stored for alerts, opt-in beta diagnostics and Live
 * Activities. It never returns a token, endpoint, install hash, activity id or
 * per-device row. No new client tracking is added.
 */

async function safeAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  try {
    return await dbAll<T>(sql, params);
  } catch {
    return [];
  }
}

async function safeGet<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  try {
    return (await dbGet<T>(sql, params)) ?? null;
  } catch {
    return null;
  }
}

function deliveryCounts(rows: Array<{ status?: unknown; count?: unknown }>) {
  const result = { sent: 0, gone: 0, failed: 0, skipped: 0, suppressed: 0 };
  for (const row of rows) {
    const status = String(row.status ?? "");
    const count = Number(row.count ?? 0) || 0;
    if (status in result) result[status as keyof typeof result] = count;
  }
  return result;
}

export async function getEngagementSnapshot(now: Date = new Date()) {
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [subscriptionRows, alertRows, notificationRows, liveStats, activeGames, beta, versionRows] =
    await Promise.all([
      safeAll<{ record?: unknown }>("SELECT record FROM push_subscriptions"),
      safeAll<{ status?: unknown; count?: unknown }>(
        "SELECT status, COUNT(*) AS count FROM alert_deliveries GROUP BY status",
      ),
      safeAll<{ status?: unknown; count?: unknown }>(
        "SELECT status, COUNT(*) AS count FROM notification_deliveries GROUP BY status",
      ),
      getLiveActivityStats(now.getTime()),
      safeGet<{ games?: unknown }>(
        "SELECT COUNT(DISTINCT game_id) AS games FROM live_activities WHERE status IN ('active', 'ending')",
      ),
      getBetaMetrics(now),
      safeAll<{ app_version?: unknown; users?: unknown; events?: unknown }>(
        `SELECT app_version, COUNT(DISTINCT install_hash) AS users, COALESCE(SUM(count), 0) AS events
           FROM beta_activity
          WHERE day >= ?
          GROUP BY app_version
          ORDER BY users DESC, events DESC
          LIMIT 10`,
        [thirtyDaysAgo],
      ),
    ]);

  const byPlatform: Record<string, number> = { web: 0, ios: 0, android: 0 };
  const categoryOptIn = Object.fromEntries(
    NOTIFICATION_CATEGORY_IDS.map((id) => [id, 0]),
  ) as Record<NotificationCategory, number>;
  const frequency: Record<string, number> = { low: 0, balanced: 0, high: 0 };
  let enabled = 0;
  let disabled = 0;
  let legacyWithoutPreferences = 0;
  let quietHoursEnabled = 0;
  let followedGameEvents = 0;
  let followedSchoolTotal = 0;
  const distinctSchools = new Set<string>();

  for (const row of subscriptionRows) {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(String(row.record ?? "{}")) as Record<string, unknown>;
    } catch {
      continue;
    }
    const platform = typeof record.platform === "string" ? record.platform : "unknown";
    byPlatform[platform] = (byPlatform[platform] ?? 0) + 1;

    const hasPreferences =
      record.preferences !== null && typeof record.preferences === "object";
    if (!hasPreferences) {
      legacyWithoutPreferences += 1;
      enabled += 1;
    } else {
      const prefs = normalizeNotificationPreferences(record.preferences);
      if (prefs.enabled) enabled += 1;
      else disabled += 1;
      if (prefs.quietHours.enabled) quietHoursEnabled += 1;
      frequency[prefs.frequency] = (frequency[prefs.frequency] ?? 0) + 1;
      for (const id of NOTIFICATION_CATEGORY_IDS) {
        if (prefs.categories[id]) categoryOptIn[id] += 1;
      }
      followedGameEvents += prefs.scope.events.length;
    }

    const recordSchools = Array.isArray(record.schools)
      ? record.schools.filter((value): value is string => typeof value === "string")
      : [];
    const prefSchools = hasPreferences
      ? normalizeNotificationPreferences(record.preferences).scope.schools
      : [];
    const schools = Array.from(new Set([...recordSchools, ...prefSchools]));
    followedSchoolTotal += schools.length;
    for (const school of schools) distinctSchools.add(school);
  }

  const notificationCategories: Record<string, number> = {};
  for (const row of await safeAll<{ category?: unknown; count?: unknown }>(
    "SELECT category, COUNT(*) AS count FROM notification_deliveries GROUP BY category",
  )) {
    const category = String(row.category ?? "");
    if (category) notificationCategories[category] = Number(row.count ?? 0) || 0;
  }

  return {
    generatedAt: now.toISOString(),
    privacy:
      "Aggregate counts only from stored alert subscriptions, opt-in beta diagnostics and Live Activity rows. No tokens, endpoints, install hashes, activity ids or per-device rows are returned. Beta engagement covers only testers who opted in; version adoption is likewise opt-in.",
    subscriptions: {
      total: subscriptionRows.length,
      byPlatform,
      notificationsEnabled: enabled,
      notificationsDisabled: disabled,
      legacyWithoutPreferences,
      categoryOptIn,
      frequency,
      quietHoursEnabled,
      followedSchoolsDistinct: distinctSchools.size,
      followedSchoolsAverage:
        subscriptionRows.length > 0
          ? Math.round((followedSchoolTotal / subscriptionRows.length) * 10) / 10
          : 0,
      followedGameEvents,
    },
    notificationDelivery: {
      alert: deliveryCounts(alertRows),
      categories: deliveryCounts(notificationRows),
      notificationCategories,
    },
    liveActivities: {
      counts: liveStats,
      activeGames: Number(activeGames?.games ?? 0) || 0,
    },
    beta: {
      activeToday: beta.activeToday,
      monthlyActive: beta.monthlyActive,
      retention: beta.retention,
      platforms: beta.platforms,
      topFeatures: beta.featureUsage.slice(0, 10),
      crashCount: beta.crashCount,
      feedbackCount: beta.feedbackCount,
    },
    appVersionAdoption: versionRows.map((row) => ({
      version: String(row.app_version ?? "unknown"),
      users: Number(row.users ?? 0) || 0,
      events: Number(row.events ?? 0) || 0,
    })),
  };
}
