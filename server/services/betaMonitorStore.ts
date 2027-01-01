import crypto from "node:crypto";
import { dbAll, dbExec, dbGet, dbRun, getDatabaseGeneration } from "../lib/sqliteDb";
import { isInstallationDeleted } from "../lib/installationTombstone";
import {
  BETA_ACTIVITY_FEATURES,
  BETA_REPORT_RETENTION_DAYS,
  BETA_RETENTION_DAYS,
  BETA_SCREEN_FEATURES,
  redactBetaText,
  type BetaPlatform,
  type BetaScreenFeature,
} from "@shared/beta";

/**
 * Privacy-conscious beta monitoring store.
 *
 * - Usage rows hold a SHA-256 hash of the app's random beta ID, never the raw
 *   id. Rows are one per install, day and feature.
 * - Crash reports and feedback hold no device or install id.
 * - Usage rows expire after 120 days; crash reports and feedback after 90 days.
 */

export interface BetaEventInput {
  installId: string;
  /** One-way installation key derived from the device secret, for scoped deletion. */
  installationId?: string;
  platform: BetaPlatform;
  appVersion: string;
  event: "app_open" | "screen_view";
  feature?: BetaScreenFeature;
}

export interface BetaCrashInput {
  platform: BetaPlatform;
  appVersion: string;
  screen: BetaScreenFeature;
  message: string;
  stack?: string;
}

export interface BetaFeedbackInput {
  platform: BetaPlatform;
  appVersion: string;
  screen: BetaScreenFeature;
  message: string;
}

export interface BetaCrashRow {
  id: number;
  occurredAt: string;
  platform: string;
  appVersion: string;
  screen: string;
  message: string;
  stack: string | null;
}

export interface BetaFeedbackRow {
  id: number;
  createdAt: string;
  platform: string;
  appVersion: string;
  screen: string;
  message: string;
}

const PRUNE_THROTTLE_MS = 6 * 60 * 60 * 1000;
const RETENTION_INTERVAL_MS = 6 * 60 * 60 * 1000;
const FIRST_RETENTION_RUN_MS = 90 * 1000;
const RETENTION_RETRY_MS = 15 * 60 * 1000;
let schemaPromise: Promise<void> | null = null;
let schemaGeneration = -1;
let lastPruneAt = 0;
let prunedGeneration = -1;
let retentionTimer: NodeJS.Timeout | null = null;
let retentionFirstTimer: NodeJS.Timeout | null = null;
let retentionRetryTimer: NodeJS.Timeout | null = null;

export interface BetaPruneResult {
  activity: number;
  crashes: number;
  feedback: number;
  total: number;
}

async function ensureSchema(): Promise<void> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = (async () => {
      await dbExec(`
        CREATE TABLE IF NOT EXISTS beta_activity (
          day TEXT NOT NULL,
          install_hash TEXT NOT NULL,
          platform TEXT NOT NULL,
          app_version TEXT NOT NULL,
          feature TEXT NOT NULL,
          count INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL,
          install_key TEXT,
          PRIMARY KEY (day, install_hash, platform, app_version, feature)
        );
      `);
      await dbExec(`
        CREATE TABLE IF NOT EXISTS beta_crashes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          occurred_at TEXT NOT NULL,
          platform TEXT NOT NULL,
          app_version TEXT NOT NULL,
          screen TEXT NOT NULL,
          message TEXT NOT NULL,
          stack TEXT
        );
      `);
      await dbExec(`
        CREATE TABLE IF NOT EXISTS beta_feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at TEXT NOT NULL,
          platform TEXT NOT NULL,
          app_version TEXT NOT NULL,
          screen TEXT NOT NULL,
          message TEXT NOT NULL
        );
      `);
      await dbExec(`CREATE INDEX IF NOT EXISTS beta_activity_day ON beta_activity (day);`);
      const betaColumns = await dbAll<{ name?: string }>("PRAGMA table_info(beta_activity)");
      if (!betaColumns.some((column) => column.name === "install_key")) {
        await dbExec("ALTER TABLE beta_activity ADD COLUMN install_key TEXT");
      }
      await dbExec(
        "CREATE INDEX IF NOT EXISTS beta_activity_install_key ON beta_activity (install_key)",
      );
      await dbExec(`CREATE INDEX IF NOT EXISTS beta_crashes_occurred_at ON beta_crashes (occurred_at);`);
      await dbExec(`CREATE INDEX IF NOT EXISTS beta_feedback_created_at ON beta_feedback (created_at);`);
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
  if (prunedGeneration !== currentGeneration) {
    prunedGeneration = currentGeneration;
    lastPruneAt = 0;
  }
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

async function deleteExpiredRows(now: Date): Promise<BetaPruneResult> {
  const usageCutoff = dayKey(shiftDays(now, -BETA_RETENTION_DAYS));
  const reportCutoff = shiftDays(now, -BETA_REPORT_RETENTION_DAYS).toISOString();
  const options = { retries: 0, busyTimeoutMs: 20, timeoutMs: 1500 } as const;
  const [activity, crashes, feedback] = await Promise.all([
    dbRun("DELETE FROM beta_activity WHERE day < ?", [usageCutoff], options),
    dbRun("DELETE FROM beta_crashes WHERE occurred_at < ?", [reportCutoff], options),
    dbRun("DELETE FROM beta_feedback WHERE created_at < ?", [reportCutoff], options),
  ]);
  const result = {
    activity: Number(activity.changes ?? 0),
    crashes: Number(crashes.changes ?? 0),
    feedback: Number(feedback.changes ?? 0),
    total: 0,
  };
  result.total = result.activity + result.crashes + result.feedback;
  return result;
}

async function pruneOldRows(now: Date): Promise<void> {
  const stamp = now.getTime();
  if (lastPruneAt && stamp - lastPruneAt < PRUNE_THROTTLE_MS) return;
  lastPruneAt = stamp;
  try {
    await deleteExpiredRows(now);
  } catch {
    // Older rows can be removed by the scheduled cleanup or a later write.
  }
}

/**
 * Delete expired beta diagnostic rows now. Called by the scheduled cleanup
 * task and by tests. Returns the number of rows removed from each table.
 */
export async function pruneExpiredBetaData(now = new Date()): Promise<BetaPruneResult> {
  await ensureSchema();
  const result = await deleteExpiredRows(now);
  lastPruneAt = now.getTime();
  return result;
}

/**
 * Remove expired usage, crash and feedback rows 90 seconds after startup and
 * every six hours after that, even when no new beta event arrives. A failed
 * run (for example, a busy database) retries after 15 minutes. Timers do not
 * keep the process alive. Safe to call more than once.
 */
export function startBetaRetentionScheduler(intervalMs = RETENTION_INTERVAL_MS): () => void {
  if (retentionTimer) return () => {};
  let running = false;
  const run = () => {
    if (running) return;
    running = true;
    void pruneExpiredBetaData()
      .then((result) => {
        if (retentionRetryTimer) {
          clearTimeout(retentionRetryTimer);
          retentionRetryTimer = null;
        }
        if (result.total > 0) {
          console.log(`Beta retention cleanup removed ${result.total} expired rows.`);
        }
      })
      .catch((error) => {
        console.error(
          "Beta retention cleanup failed:",
          error instanceof Error ? error.message : error,
        );
        if (retentionTimer && !retentionRetryTimer) {
          retentionRetryTimer = setTimeout(() => {
            retentionRetryTimer = null;
            run();
          }, RETENTION_RETRY_MS);
          retentionRetryTimer.unref?.();
        }
      })
      .finally(() => {
        running = false;
      });
  };
  retentionFirstTimer = setTimeout(run, FIRST_RETENTION_RUN_MS);
  retentionFirstTimer.unref?.();
  retentionTimer = setInterval(run, Math.max(60_000, intervalMs));
  retentionTimer.unref?.();
  return () => {
    if (retentionFirstTimer) clearTimeout(retentionFirstTimer);
    if (retentionTimer) clearInterval(retentionTimer);
    if (retentionRetryTimer) clearTimeout(retentionRetryTimer);
    retentionFirstTimer = null;
    retentionTimer = null;
    retentionRetryTimer = null;
  };
}

function installHash(installId: string): string {
  return crypto.createHash("sha256").update(installId, "utf8").digest("hex").slice(0, 32);
}

/**
 * Delete opt-in beta usage rows bound to one installation key. The key is
 * derived from the device-held secret, so a beta ID or another public value
 * cannot authorize deletion. Rows recorded by older builds without a binding
 * are left to their 120-day expiry. Crash reports and feedback hold no
 * installation identifier by design and expire under their own limit.
 */
export async function deleteBetaActivityForInstallKey(installKey: string): Promise<number> {
  if (!/^[a-f0-9]{64}$/.test(installKey)) return 0;
  await ensureSchema();
  const result = await dbRun("DELETE FROM beta_activity WHERE install_key = ?", [installKey]);
  return Number(result.changes ?? 0);
}

export async function recordBetaEvent(input: BetaEventInput, now = new Date()): Promise<void> {
  await ensureSchema();
  const installKey =
    typeof input.installationId === "string" && /^[a-f0-9]{64}$/.test(input.installationId)
      ? input.installationId
      : null;
  if (installKey && (await isInstallationDeleted(installKey))) return;
  const feature =
    input.event === "app_open"
      ? "app_open"
      : input.feature && (BETA_SCREEN_FEATURES as readonly string[]).includes(input.feature)
        ? input.feature
        : "other";
  if (!(BETA_ACTIVITY_FEATURES as readonly string[]).includes(feature)) return;
  const hash = installHash(input.installId);
  await dbRun(
    `INSERT INTO beta_activity
       (day, install_hash, platform, app_version, feature, count, updated_at, install_key)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(day, install_hash, platform, app_version, feature) DO UPDATE SET
       count = count + 1,
       updated_at = excluded.updated_at,
       install_key = COALESCE(beta_activity.install_key, excluded.install_key)`,
    [
      dayKey(now),
      hash,
      input.platform,
      input.appVersion.slice(0, 32),
      feature,
      now.getTime(),
      installKey,
    ],
    { retries: 2, timeoutMs: 4000 },
  );
  if (installKey) {
    // Bind older rows for the same beta ID when an updated app supplies the
    // installation key, so a deletion after an update covers the full history.
    await dbRun(
      "UPDATE beta_activity SET install_key = ? WHERE install_hash = ? AND install_key IS NULL",
      [installKey, hash],
      { retries: 2, timeoutMs: 4000 },
    );
  }
  await pruneOldRows(now);
}

export async function recordBetaCrash(input: BetaCrashInput, now = new Date()): Promise<number> {
  await ensureSchema();
  // The app redacts before sending; redact again here so a direct caller cannot
  // store emails, tokens, query strings, IP addresses or device ids.
  const message = redactBetaText(input.message).slice(0, 500);
  const stack = input.stack ? redactBetaText(input.stack).slice(0, 4000) : null;
  const result = await dbRun(
    `INSERT INTO beta_crashes
       (occurred_at, platform, app_version, screen, message, stack)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      now.toISOString(),
      input.platform,
      input.appVersion.slice(0, 32),
      input.screen,
      message,
      stack,
    ],
    { retries: 2, timeoutMs: 4000 },
  );
  await pruneOldRows(now);
  return result.lastInsertRowid;
}

export async function submitBetaFeedback(
  input: BetaFeedbackInput,
  now = new Date(),
): Promise<number> {
  await ensureSchema();
  const result = await dbRun(
    `INSERT INTO beta_feedback
       (created_at, platform, app_version, screen, message)
     VALUES (?, ?, ?, ?, ?)`,
    [
      now.toISOString(),
      input.platform,
      input.appVersion.slice(0, 32),
      input.screen,
      input.message.slice(0, 2000),
    ],
    { retries: 2, timeoutMs: 4000 },
  );
  await pruneOldRows(now);
  return result.lastInsertRowid;
}

function mapCrash(row: Record<string, unknown>): BetaCrashRow {
  return {
    id: Number(row.id),
    occurredAt: String(row.occurred_at),
    platform: String(row.platform),
    appVersion: String(row.app_version),
    screen: String(row.screen),
    message: String(row.message),
    stack: row.stack == null ? null : String(row.stack),
  };
}

function mapFeedback(row: Record<string, unknown>): BetaFeedbackRow {
  return {
    id: Number(row.id),
    createdAt: String(row.created_at),
    platform: String(row.platform),
    appVersion: String(row.app_version),
    screen: String(row.screen),
    message: String(row.message),
  };
}

export async function getRecentBetaCrashes(limit = 50): Promise<BetaCrashRow[]> {
  await ensureSchema();
  const capped = Math.max(1, Math.min(limit, 200));
  const rows = await dbAll<Record<string, unknown>>(
    "SELECT id, occurred_at, platform, app_version, screen, message, stack FROM beta_crashes ORDER BY id DESC LIMIT ?",
    [capped],
  );
  return rows.map(mapCrash);
}

export async function getRecentBetaFeedback(limit = 50): Promise<BetaFeedbackRow[]> {
  await ensureSchema();
  const capped = Math.max(1, Math.min(limit, 200));
  const rows = await dbAll<Record<string, unknown>>(
    "SELECT id, created_at, platform, app_version, screen, message FROM beta_feedback ORDER BY id DESC LIMIT ?",
    [capped],
  );
  return rows.map(mapFeedback);
}

interface ActivityRow {
  day: string;
  install_hash: string;
  platform: string;
  app_version: string;
  feature: string;
  count: number;
}

export interface RetentionCohort {
  cohortDay: string;
  cohortSize: number;
  d1Eligible: boolean;
  d1Retained: number;
  d7Eligible: boolean;
  d7Retained: number;
}

export async function getBetaMetrics(now = new Date()) {
  await ensureSchema();
  const today = dayKey(now);
  const start30 = dayKey(shiftDays(now, -29));
  const retentionStart = dayKey(shiftDays(now, -BETA_RETENTION_DAYS));
  const rows = await dbAll<ActivityRow>(
    `SELECT day, install_hash, platform, app_version, feature, count
       FROM beta_activity
      WHERE day >= ? AND day <= ?`,
    [retentionStart, today],
  );

  const installDays = new Map<string, Set<string>>();
  const dayUsers = new Map<string, Set<string>>();
  const platformUsers = new Map<string, Set<string>>();
  const featureCounts = new Map<string, { count: number; users: Set<string> }>();
  let activeToday = 0;
  const active30Set = new Set<string>();

  for (const row of rows) {
    const day = String(row.day);
    const install = String(row.install_hash);
    let days = installDays.get(install);
    if (!days) {
      days = new Set<string>();
      installDays.set(install, days);
    }
    days.add(day);
    if (day >= start30) {
      active30Set.add(install);
      let usersToday = dayUsers.get(day);
      if (!usersToday) {
        usersToday = new Set<string>();
        dayUsers.set(day, usersToday);
      }
      usersToday.add(install);
      let usersPlatform = platformUsers.get(String(row.platform));
      if (!usersPlatform) {
        usersPlatform = new Set<string>();
        platformUsers.set(String(row.platform), usersPlatform);
      }
      usersPlatform.add(install);
      const feature = String(row.feature);
      const entry = featureCounts.get(feature) ?? { count: 0, users: new Set<string>() };
      entry.count += Number(row.count ?? 0);
      entry.users.add(install);
      featureCounts.set(feature, entry);
    }
  }
  activeToday = dayUsers.get(today)?.size ?? 0;

  const dailyActive: Array<{ day: string; users: number }> = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const day = dayKey(shiftDays(now, -offset));
    dailyActive.push({ day, users: dayUsers.get(day)?.size ?? 0 });
  }

  const featureUsage = Array.from(featureCounts.entries())
    .map(([feature, entry]) => ({ feature, events: entry.count, users: entry.users.size }))
    .sort((a, b) => b.users - a.users || b.events - a.events || a.feature.localeCompare(b.feature));

  const platforms = Array.from(platformUsers.entries())
    .map(([platform, users]) => ({ platform, users: users.size }))
    .sort((a, b) => b.users - a.users || a.platform.localeCompare(b.platform));

  // Cohorts: installs grouped by their first active day in the retention
  // window. D1 and D7 count installs active on the next day / seventh day.
  const firstDayByInstall = new Map<string, string>();
  for (const entry of Array.from(installDays.entries())) {
    const install = entry[0];
    const days = entry[1];
    const first = Array.from(days).sort()[0];
    if (first) firstDayByInstall.set(install, first);
  }
  const cohortsByDay = new Map<string, { size: number; days: Map<string, string[]> }>();
  for (const entry of Array.from(firstDayByInstall.entries())) {
    const install = entry[0];
    const first = entry[1];
    const days = Array.from(installDays.get(install) ?? []).sort();
    const cohort = cohortsByDay.get(first) ?? { size: 0, days: new Map<string, string[]>() };
    cohort.size += 1;
    cohort.days.set(install, days);
    cohortsByDay.set(first, cohort);
  }
  const cohorts: RetentionCohort[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const cohortDay = dayKey(shiftDays(now, -offset));
    const cohort = cohortsByDay.get(cohortDay);
    if (!cohort) continue;
    const d1Day = dayKey(shiftDays(new Date(`${cohortDay}T00:00:00.000Z`), 1));
    const d7Day = dayKey(shiftDays(new Date(`${cohortDay}T00:00:00.000Z`), 7));
    let d1Retained = 0;
    let d7Retained = 0;
    for (const days of Array.from(cohort.days.values())) {
      if (days.includes(d1Day)) d1Retained += 1;
      if (days.includes(d7Day)) d7Retained += 1;
    }
    cohorts.push({
      cohortDay,
      cohortSize: cohort.size,
      d1Eligible: d1Day <= today,
      d1Retained: d1Day <= today ? d1Retained : 0,
      d7Eligible: d7Day <= today,
      d7Retained: d7Day <= today ? d7Retained : 0,
    });
  }

  const retentionSummary = (key: "d1" | "d7") => {
    const eligible = cohorts.filter((cohort) => cohort[`${key}Eligible` as "d1Eligible" | "d7Eligible"]);
    const denominator = eligible.reduce((sum, cohort) => sum + cohort.cohortSize, 0);
    const retained = eligible.reduce(
      (sum, cohort) => sum + cohort[`${key}Retained` as "d1Retained" | "d7Retained"],
      0,
    );
    return {
      eligibleUsers: denominator,
      retainedUsers: retained,
      rate: denominator > 0 ? Math.round((retained / denominator) * 1000) / 10 : null,
    };
  };

  const crashCount = Number(
    (await dbGet<{ count: number }>("SELECT COUNT(*) AS count FROM beta_crashes"))?.count ?? 0,
  );
  const feedbackCount = Number(
    (await dbGet<{ count: number }>("SELECT COUNT(*) AS count FROM beta_feedback"))?.count ?? 0,
  );

  return {
    generatedAt: now.toISOString(),
    today,
    activeToday,
    monthlyActive: active30Set.size,
    dailyActive,
    featureUsage,
    platforms,
    retention: {
      d1: retentionSummary("d1"),
      d7: retentionSummary("d7"),
      cohorts,
    },
    crashCount,
    feedbackCount,
    retentionDays: BETA_RETENTION_DAYS,
    reportRetentionDays: BETA_REPORT_RETENTION_DAYS,
    privacy:
      "Usage counts use a one-way hash of the app's random beta ID. Crash reports and feedback hold no device ID.",
  };
}

/** Test helper: remove stored beta rows without resetting any other table. */
export async function clearBetaMonitoringForTests(): Promise<void> {
  await ensureSchema();
  await dbRun("DELETE FROM beta_activity");
  await dbRun("DELETE FROM beta_crashes");
  await dbRun("DELETE FROM beta_feedback");
}
