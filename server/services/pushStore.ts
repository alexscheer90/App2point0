import crypto from "node:crypto";
import fs from "node:fs";
import {
  normalizeNotificationPreferences,
  type NotificationCategory,
  type NotificationPreferences,
} from "@shared/notifications";
import {
  dbAll,
  dbExec,
  dbGet,
  dbRun,
  dbTransaction,
  getDatabaseGeneration,
  getLegacyPushStorePath,
  SqliteUnavailableError,
} from "../lib/sqliteDb";
import { isInstallationDeleted } from "../lib/installationTombstone";

/**
 * Durable push subscriptions, server keys and alert delivery records.
 *
 * Data lives in the SQLite worker store so subscriptions survive a restart and
 * database waits never block the main loop. The old JSON file is imported once
 * when the database is first opened, so existing devices keep their alerts.
 */

export type PushPlatform = "web" | "android" | "ios";

export interface WebPushSubscription {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
}

export interface PushSubscriptionRecord {
  id: string;
  platform: PushPlatform;
  web?: WebPushSubscription;
  token?: string;
  schools: string[];
  /** Complete 2.1.0 notification preferences when the device sent them. */
  preferences?: NotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export type AlertDeliveryStatus = "sent" | "gone" | "failed" | "skipped";
export type NotificationDeliveryStatus = AlertDeliveryStatus | "suppressed";

export interface NotificationDeliveryHistoryEntry {
  sentAt: number;
  category?: NotificationCategory;
}

export interface AlertDeliveryTarget {
  status: AlertDeliveryStatus;
  attempts: number;
  lastAttemptAt: string;
}

export interface AlertDeliveryRecord {
  targets: Record<string, AlertDeliveryTarget>;
  updatedAt: string;
}

interface LegacyPushStoreData {
  vapid?: { publicKey: string; privateKey: string };
  subscriptions?: Record<string, PushSubscriptionRecord>;
  sent?: Record<string, string>;
  deliveries?: Record<string, AlertDeliveryRecord>;
}

const MAX_SUBSCRIPTIONS = 10_000;
const MAX_SCHOOLS = 60;
const SENT_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const NOTIFICATION_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
let lastNotificationPruneAt = 0;

let schemaPromise: Promise<boolean> | null = null;
let schemaGeneration = -1;
let warningLogged = false;

function warn(error: unknown): void {
  if (warningLogged) return;
  warningLogged = true;
  console.error(
    "Push store unavailable:",
    error instanceof Error ? error.message : String(error),
  );
}

async function migrateLegacyJson(): Promise<void> {
  const done = await dbGet<{ value: string }>(
    "SELECT value FROM store_meta WHERE key = 'legacy_migrated'",
  );
  if (done) return;

  const statements: Array<{ sql: string; params?: unknown[] }> = [];
  try {
    const legacyPath = getLegacyPushStorePath();
    if (fs.existsSync(legacyPath)) {
      const raw = JSON.parse(fs.readFileSync(legacyPath, "utf8")) as LegacyPushStoreData;
      for (const [id, record] of Object.entries(raw.subscriptions ?? {})) {
        if (!record || typeof record !== "object") continue;
        statements.push({
          sql: "INSERT OR IGNORE INTO push_subscriptions (id, record, created_at, updated_at) VALUES (?, ?, ?, ?)",
          params: [
            id,
            JSON.stringify(record),
            record.createdAt || new Date().toISOString(),
            record.updatedAt || new Date().toISOString(),
          ],
        });
      }
      if (raw.vapid?.publicKey && raw.vapid?.privateKey) {
        statements.push({
          sql: "INSERT OR REPLACE INTO push_vapid (id, public_key, private_key) VALUES (1, ?, ?)",
          params: [raw.vapid.publicKey, raw.vapid.privateKey],
        });
      }
      for (const [gameId, at] of Object.entries(raw.sent ?? {})) {
        if (typeof at === "string") {
          statements.push({
            sql: "INSERT OR IGNORE INTO alert_sent (game_id, sent_at) VALUES (?, ?)",
            params: [gameId, at],
          });
        }
      }
      for (const [gameId, delivery] of Object.entries(raw.deliveries ?? {})) {
        for (const [subscriptionId, target] of Object.entries(delivery?.targets ?? {})) {
          statements.push({
            sql: `INSERT OR REPLACE INTO alert_deliveries
                    (game_id, subscription_id, status, attempts, last_attempt_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?)`,
            params: [
              gameId,
              subscriptionId,
              target.status,
              target.attempts ?? 0,
              target.lastAttemptAt || delivery.updatedAt || new Date().toISOString(),
              delivery.updatedAt || new Date().toISOString(),
            ],
          });
        }
      }
    }
  } catch (error) {
    console.error(
      "Could not import the legacy push store:",
      error instanceof Error ? error.message : error,
    );
  }

  statements.push({
    sql: "INSERT OR REPLACE INTO store_meta (key, value) VALUES ('legacy_migrated', ?)",
    params: [new Date().toISOString()],
  });
  await dbTransaction(statements, { retries: 4 });
}

async function initializeStore(): Promise<boolean> {
  try {
    await dbExec(`
      CREATE TABLE IF NOT EXISTS store_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS push_vapid (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        public_key TEXT NOT NULL,
        private_key TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id TEXT PRIMARY KEY,
        record TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        install_key TEXT
      );
      CREATE TABLE IF NOT EXISTS alert_sent (
        game_id TEXT PRIMARY KEY,
        sent_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS alert_deliveries (
        game_id TEXT NOT NULL,
        subscription_id TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL,
        last_attempt_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (game_id, subscription_id)
      );
      CREATE TABLE IF NOT EXISTS notification_events (
        event_key TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        occurred_at TEXT,
        processed_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS notification_deliveries (
        event_key TEXT NOT NULL,
        subscription_id TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL,
        last_attempt_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (event_key, subscription_id)
      );
      CREATE INDEX IF NOT EXISTS idx_notification_deliveries_sub_time
        ON notification_deliveries (subscription_id, last_attempt_at);
      CREATE INDEX IF NOT EXISTS idx_notification_deliveries_status_time
        ON notification_deliveries (status, last_attempt_at);
      CREATE INDEX IF NOT EXISTS idx_notification_events_processed
        ON notification_events (processed_at);
    `);
    // Additive migration for databases created before installation-scoped deletion.
    const columns = await dbAll<{ name?: string }>("PRAGMA table_info(push_subscriptions)");
    if (!columns.some((column) => column.name === "install_key")) {
      await dbExec("ALTER TABLE push_subscriptions ADD COLUMN install_key TEXT");
    }
    await dbExec(
      "CREATE INDEX IF NOT EXISTS idx_push_subscriptions_install_key ON push_subscriptions (install_key)",
    );
    await migrateLegacyJson();
    return true;
  } catch (error) {
    if (error instanceof SqliteUnavailableError) {
      warn(error);
      return false;
    }
    throw error;
  }
}

async function openStore(): Promise<boolean> {
  const currentGeneration = getDatabaseGeneration();
  if (!schemaPromise || schemaGeneration !== currentGeneration) {
    schemaGeneration = currentGeneration;
    schemaPromise = initializeStore().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

function subscriptionId(platform: PushPlatform, key: string): string {
  return crypto.createHash("sha256").update(`${platform}:${key}`).digest("hex").slice(0, 32);
}

function parseSubscription(raw: unknown): PushSubscriptionRecord | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as PushSubscriptionRecord;
    return parsed && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

export async function getStoredVapidKeys(): Promise<{
  publicKey: string;
  privateKey: string;
} | null> {
  if (!(await openStore())) return null;
  const row = await dbGet<{ public_key: string; private_key: string }>(
    "SELECT public_key, private_key FROM push_vapid WHERE id = 1",
  );
  const publicKey = typeof row?.public_key === "string" ? row.public_key : "";
  const privateKey = typeof row?.private_key === "string" ? row.private_key : "";
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

export async function setStoredVapidKeys(keys: {
  publicKey: string;
  privateKey: string;
}): Promise<void> {
  if (!(await openStore())) return;
  await dbRun(
    "INSERT INTO push_vapid (id, public_key, private_key) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET public_key = excluded.public_key, private_key = excluded.private_key",
    [keys.publicKey, keys.privateKey],
  );
}

export async function getSubscription(
  platform: PushPlatform,
  key: string,
): Promise<PushSubscriptionRecord | null> {
  if (!(await openStore())) return null;
  const row = await dbGet<{ record: string }>(
    "SELECT record FROM push_subscriptions WHERE id = ?",
    [subscriptionId(platform, key)],
  );
  return parseSubscription(row?.record);
}

export async function listSubscriptions(): Promise<PushSubscriptionRecord[]> {
  if (!(await openStore())) return [];
  const rows = await dbAll<{ record: string }>(
    "SELECT record FROM push_subscriptions ORDER BY created_at ASC",
  );
  return rows
    .map((row) => parseSubscription(row.record))
    .filter((record): record is PushSubscriptionRecord => record !== null);
}

export async function upsertSubscription(input: {
  platform: PushPlatform;
  web?: WebPushSubscription;
  token?: string;
  schools?: string[];
  preferences?: unknown;
  /** One-way installation key derived from the device secret. */
  installationId?: string;
}): Promise<PushSubscriptionRecord | null> {
  if (!(await openStore())) return null;
  const key = input.platform === "web" ? input.web?.endpoint : input.token;
  if (!key) return null;
  const id = subscriptionId(input.platform, key);
  const existing = await getSubscription(input.platform, key);
  if (!existing) {
    const countRow = await dbGet<{ count: number }>(
      "SELECT COUNT(*) AS count FROM push_subscriptions",
    );
    if (Number(countRow?.count ?? 0) >= MAX_SUBSCRIPTIONS) return null;
  }

  const preferences =
    input.preferences && typeof input.preferences === "object"
      ? normalizeNotificationPreferences(input.preferences)
      : undefined;

  const rawSchools = Array.isArray(input.schools)
    ? input.schools
    : preferences?.scope.schools ?? [];
  const schools = Array.from(
    new Set(
      (rawSchools as unknown[])
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim().slice(0, 64))
        .filter(Boolean),
    ),
  ).slice(0, MAX_SCHOOLS);

  const now = new Date().toISOString();
  const record: PushSubscriptionRecord = {
    id,
    platform: input.platform,
    web: input.platform === "web" ? input.web : undefined,
    token: input.platform === "web" ? undefined : input.token,
    schools,
    ...(preferences ? { preferences } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  const installKey =
    typeof input.installationId === "string" && /^[a-f0-9]{64}$/.test(input.installationId)
      ? input.installationId
      : null;
  // A stale or in-flight sync with a deleted installation key must not
  // recreate a subscription that the reader just deleted.
  if (installKey && (await isInstallationDeleted(installKey))) return null;

  // A renewed device token is a new row. Remove older rows for the same
  // installation and platform so one device does not get each alert twice.
  // Rows from legacy clients without an installation key stay untouched.
  const staleIds: string[] = [];
  if (installKey) {
    const rows = await dbAll<{ id: string; record: string }>(
      "SELECT id, record FROM push_subscriptions WHERE install_key = ? AND id != ?",
      [installKey, id],
    );
    for (const row of rows) {
      const other = parseSubscription(row.record);
      if (other?.platform === input.platform) staleIds.push(row.id);
    }
  }

  const statements: Array<{ sql: string; params?: unknown[] }> = [
    {
      sql: `INSERT INTO push_subscriptions (id, record, created_at, updated_at, install_key)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET record = excluded.record, updated_at = excluded.updated_at,
              install_key = COALESCE(excluded.install_key, push_subscriptions.install_key)`,
      params: [id, JSON.stringify(record), record.createdAt, now, installKey],
    },
  ];
  if (staleIds.length > 0) {
    const placeholders = staleIds.map(() => "?").join(",");
    statements.push(
      {
        sql: `DELETE FROM notification_deliveries WHERE subscription_id IN (${placeholders})`,
        params: staleIds,
      },
      {
        sql: `DELETE FROM alert_deliveries WHERE subscription_id IN (${placeholders})`,
        params: staleIds,
      },
      {
        sql: `DELETE FROM push_subscriptions WHERE id IN (${placeholders}) AND install_key = ? AND id != ?`,
        params: [...staleIds, installKey, id],
      },
    );
  }
  await dbTransaction(statements, { retries: 4 });
  return record;
}

export async function removeSubscriptionById(id: string): Promise<boolean> {
  if (!(await openStore())) return false;
  const result = await dbRun("DELETE FROM push_subscriptions WHERE id = ?", [id]);
  return result.changes > 0;
}

export async function removeSubscription(
  platform: PushPlatform,
  key: string,
): Promise<boolean> {
  return await removeSubscriptionById(subscriptionId(platform, key));
}

/**
 * Delete every push subscription registered by one installation, plus its
 * pending notification delivery bookkeeping. Returns the number of
 * subscriptions removed. The installation key is a one-way value, so a caller
 * cannot remove another installation's rows by guessing a public identifier.
 */
export async function deleteSubscriptionsByInstallKey(
  installKey: string,
): Promise<{ subscriptions: number; deliveries: number }> {
  if (!/^[a-f0-9]{64}$/.test(installKey)) return { subscriptions: 0, deliveries: 0 };
  if (!(await openStore())) return { subscriptions: 0, deliveries: 0 };
  const rows = await dbAll<{ id: string }>(
    "SELECT id FROM push_subscriptions WHERE install_key = ?",
    [installKey],
  );
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return { subscriptions: 0, deliveries: 0 };
  const placeholders = ids.map(() => "?").join(",");
  const statements = [
    { sql: `DELETE FROM notification_deliveries WHERE subscription_id IN (${placeholders})`, params: ids },
    { sql: `DELETE FROM alert_deliveries WHERE subscription_id IN (${placeholders})`, params: ids },
    { sql: "DELETE FROM push_subscriptions WHERE install_key = ?", params: [installKey] },
  ];
  const results = await dbTransaction(statements, { retries: 4 });
  const deliveries =
    Number((results[0] as { changes?: number } | null)?.changes ?? 0) +
    Number((results[1] as { changes?: number } | null)?.changes ?? 0);
  return { subscriptions: ids.length, deliveries };
}

export async function wasGameAlertSent(gameId: string): Promise<boolean> {
  if (!(await openStore())) return false;
  const sent = await dbGet<{ found: number }>(
    "SELECT 1 AS found FROM alert_sent WHERE game_id = ?",
    [gameId],
  );
  if (sent) return true;
  const rows = await dbAll<{ status: string }>(
    "SELECT status FROM alert_deliveries WHERE game_id = ?",
    [gameId],
  );
  if (rows.length === 0) return false;
  // A game is complete only when every target got the alert or its token is
  // gone. Failed and skipped targets stay open for a per-device retry.
  return rows.every((row) => row.status === "sent" || row.status === "gone");
}

export async function markGameAlertSent(gameId: string): Promise<void> {
  if (!(await openStore())) return;
  const cutoff = new Date(Date.now() - SENT_RETENTION_MS).toISOString();
  await dbTransaction(
    [
      { sql: "DELETE FROM alert_sent WHERE sent_at < ?", params: [cutoff] },
      { sql: "DELETE FROM alert_deliveries WHERE updated_at < ?", params: [cutoff] },
      {
        sql: "INSERT INTO alert_sent (game_id, sent_at) VALUES (?, ?) ON CONFLICT(game_id) DO UPDATE SET sent_at = excluded.sent_at",
        params: [gameId, new Date().toISOString()],
      },
    ],
    { retries: 4 },
  );
}

/** Per-device state for one game's alert, or null when none was recorded. */
export async function getAlertDelivery(gameId: string): Promise<AlertDeliveryRecord | null> {
  if (!(await openStore())) return null;
  const rows = await dbAll<{
    subscription_id: string;
    status: string;
    attempts: number;
    last_attempt_at: string;
    updated_at: string;
  }>(
    "SELECT subscription_id, status, attempts, last_attempt_at, updated_at FROM alert_deliveries WHERE game_id = ?",
    [gameId],
  );
  if (rows.length === 0) return null;
  const targets: Record<string, AlertDeliveryTarget> = {};
  let updatedAt = "";
  for (const row of rows) {
    const id = String(row.subscription_id);
    const rowUpdated = String(row.updated_at || "");
    targets[id] = {
      status: String(row.status) as AlertDeliveryStatus,
      attempts: Number(row.attempts ?? 0),
      lastAttemptAt: String(row.last_attempt_at || ""),
    };
    if (rowUpdated > updatedAt) updatedAt = rowUpdated;
  }
  return { targets, updatedAt: updatedAt || new Date().toISOString() };
}

/** Save one device's send result and return the status for that device. */
export async function recordAlertDelivery(
  gameId: string,
  subscriptionIdValue: string,
  status: AlertDeliveryStatus,
): Promise<AlertDeliveryRecord> {
  if (!(await openStore())) {
    const now = new Date().toISOString();
    return {
      targets: {
        [subscriptionIdValue]: { status, attempts: 1, lastAttemptAt: now },
      },
      updatedAt: now,
    };
  }
  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO alert_deliveries
     (game_id, subscription_id, status, attempts, last_attempt_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(game_id, subscription_id) DO UPDATE SET
       status = excluded.status,
       attempts = alert_deliveries.attempts + 1,
       last_attempt_at = excluded.last_attempt_at,
       updated_at = excluded.updated_at`,
    [gameId, subscriptionIdValue, status, 1, now, now],
    { retries: 4 },
  );
  return (
    (await getAlertDelivery(gameId)) ?? {
      targets: {
        [subscriptionIdValue]: { status, attempts: 1, lastAttemptAt: now },
      },
      updatedAt: now,
    }
  );
}

/** True when this device already got the alert or its token is gone. */
export async function wasAlertDeliveredTo(
  gameId: string,
  subscriptionIdValue: string,
): Promise<boolean> {
  if (!(await openStore())) return false;
  const row = await dbGet<{ status: string }>(
    "SELECT status FROM alert_deliveries WHERE game_id = ? AND subscription_id = ?",
    [gameId, subscriptionIdValue],
  );
  return row?.status === "sent" || row?.status === "gone";
}

// ---------------------------------------------------------------------------
// Notification engine records (games, news, media and quiet-hour suppressions)
// ---------------------------------------------------------------------------

/** True when any device has already processed this exact event key. */
export async function hasNotificationEvent(eventKey: string): Promise<boolean> {
  if (!(await openStore())) return false;
  const row = await dbGet<{ found: number }>(
    "SELECT 1 AS found FROM notification_events WHERE event_key = ?",
    [eventKey],
  );
  return Boolean(row);
}

/** Remember an event globally so a restart or new subscriber cannot replay it. */
export async function markNotificationEventProcessed(
  eventKey: string,
  category: NotificationCategory | "test",
  occurredAt?: string,
): Promise<void> {
  if (!(await openStore())) return;
  await dbRun(
    `INSERT INTO notification_events (event_key, category, occurred_at, processed_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(event_key) DO UPDATE SET
       category = excluded.category,
       occurred_at = excluded.occurred_at,
       processed_at = excluded.processed_at`,
    [eventKey, category, occurredAt ?? null, new Date().toISOString()],
    { retries: 4 },
  );
  await maybePruneNotificationData();
}

export async function getNotificationDelivery(
  eventKey: string,
  subscriptionIdValue: string,
): Promise<{ status: NotificationDeliveryStatus; attempts: number; category: string } | null> {
  if (!(await openStore())) return null;
  const row = await dbGet<{ status: string; attempts: number; category: string }>(
    "SELECT status, attempts, category FROM notification_deliveries WHERE event_key = ? AND subscription_id = ?",
    [eventKey, subscriptionIdValue],
  );
  if (!row) return null;
  return {
    status: String(row.status) as NotificationDeliveryStatus,
    attempts: Number(row.attempts ?? 0),
    category: String(row.category ?? ""),
  };
}

/** Save one device's result for one notification event. */
export async function recordNotificationDelivery(
  eventKey: string,
  subscriptionIdValue: string,
  category: NotificationCategory,
  status: NotificationDeliveryStatus,
): Promise<void> {
  if (!(await openStore())) return;
  const now = new Date().toISOString();
  await dbRun(
    `INSERT INTO notification_deliveries
     (event_key, subscription_id, category, status, attempts, last_attempt_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(event_key, subscription_id) DO UPDATE SET
       category = excluded.category,
       status = excluded.status,
       attempts = notification_deliveries.attempts + 1,
       last_attempt_at = excluded.last_attempt_at,
       updated_at = excluded.updated_at`,
    [eventKey, subscriptionIdValue, category, status, now, now],
    { retries: 4 },
  );
  await maybePruneNotificationData();
}

/** True when this device already got or permanently suppressed the event. */
export async function wasNotificationHandledFor(
  eventKey: string,
  subscriptionIdValue: string,
): Promise<boolean> {
  const delivery = await getNotificationDelivery(eventKey, subscriptionIdValue);
  return delivery?.status === "sent" || delivery?.status === "gone" || delivery?.status === "suppressed";
}

/** Successful sends to one device in the recent window, for frequency limits. */
export async function getRecentDeliveryHistory(
  subscriptionIdValue: string,
  sinceMs: number,
): Promise<NotificationDeliveryHistoryEntry[]> {
  if (!(await openStore())) return [];
  const cutoff = new Date(sinceMs).toISOString();
  const rows = await dbAll<{ category: string; last_attempt_at: string }>(
    `SELECT category, last_attempt_at FROM notification_deliveries
     WHERE subscription_id = ? AND status = 'sent' AND last_attempt_at >= ?
     ORDER BY last_attempt_at DESC`,
    [subscriptionIdValue, cutoff],
  );
  const entries: NotificationDeliveryHistoryEntry[] = [];
  for (const row of rows) {
    const sentAt = Date.parse(String(row.last_attempt_at));
    if (!Number.isFinite(sentAt)) continue;
    entries.push({ sentAt, category: String(row.category) as NotificationCategory });
  }
  entries.sort((a, b) => a.sentAt - b.sentAt);
  return entries;
}

/** Remove old notification dedupe and delivery rows. Safe to call often. */
export async function pruneNotificationData(now: number = Date.now()): Promise<void> {
  if (!(await openStore())) return;
  const cutoff = new Date(now - NOTIFICATION_RETENTION_MS).toISOString();
  await dbTransaction(
    [
      { sql: "DELETE FROM notification_events WHERE processed_at < ?", params: [cutoff] },
      { sql: "DELETE FROM notification_deliveries WHERE updated_at < ?", params: [cutoff] },
    ],
    { retries: 2 },
  );
  lastNotificationPruneAt = now;
}

async function maybePruneNotificationData(): Promise<void> {
  const now = Date.now();
  if (now - lastNotificationPruneAt < 60 * 60 * 1000) return;
  lastNotificationPruneAt = now;
  try {
    await pruneNotificationData(now);
  } catch {
    // Pruning is housekeeping and must not fail a delivery record.
  }
}

/** For checks: allow a new schema and clear the in-memory prune timer. */
export function resetPushStoreForTests(): void {
  lastNotificationPruneAt = 0;
}
