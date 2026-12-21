import crypto from "node:crypto";
import fs from "node:fs";
import { getDatabase, getLegacyPushStorePath, type SqliteDatabase } from "../lib/sqliteDb";

/**
 * Durable push subscriptions, server keys and alert delivery records.
 *
 * Data lives in the SQLite store so subscriptions survive a restart. The old
 * JSON file is imported once when the database is first opened, so existing
 * devices keep their alerts.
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
  createdAt: string;
  updatedAt: string;
}

export type AlertDeliveryStatus = "sent" | "gone" | "failed" | "skipped";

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

const MAX_SUBSCRIPTIONS = 50_000;
const MAX_SCHOOLS = 60;
const SENT_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

let schemaReady = false;

function openStore(): SqliteDatabase | null {
  const db = getDatabase();
  if (!db) return null;
  if (!schemaReady) {
    db.exec(`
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
        updated_at TEXT NOT NULL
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
    `);
    schemaReady = true;
    migrateLegacyJson(db);
  }
  return db;
}

function migrateLegacyJson(db: SqliteDatabase): void {
  const done = db.prepare("SELECT value FROM store_meta WHERE key = 'legacy_migrated'").get();
  if (done) return;

  try {
    const legacyPath = getLegacyPushStorePath();
    if (fs.existsSync(legacyPath)) {
      const raw = JSON.parse(fs.readFileSync(legacyPath, "utf8")) as LegacyPushStoreData;
      const insertSub = db.prepare(
        "INSERT OR IGNORE INTO push_subscriptions (id, record, created_at, updated_at) VALUES (?, ?, ?, ?)",
      );
      for (const [id, record] of Object.entries(raw.subscriptions ?? {})) {
        if (!record || typeof record !== "object") continue;
        insertSub.run(id, JSON.stringify(record), record.createdAt || new Date().toISOString(), record.updatedAt || new Date().toISOString());
      }
      if (raw.vapid?.publicKey && raw.vapid?.privateKey) {
        db.prepare(
          "INSERT OR REPLACE INTO push_vapid (id, public_key, private_key) VALUES (1, ?, ?)",
        ).run(raw.vapid.publicKey, raw.vapid.privateKey);
      }
      const insertSent = db.prepare(
        "INSERT OR IGNORE INTO alert_sent (game_id, sent_at) VALUES (?, ?)",
      );
      for (const [gameId, at] of Object.entries(raw.sent ?? {})) {
        if (typeof at === "string") insertSent.run(gameId, at);
      }
      const insertDelivery = db.prepare(
        `INSERT OR REPLACE INTO alert_deliveries
         (game_id, subscription_id, status, attempts, last_attempt_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const [gameId, delivery] of Object.entries(raw.deliveries ?? {})) {
        for (const [subscriptionId, target] of Object.entries(delivery?.targets ?? {})) {
          insertDelivery.run(
            gameId,
            subscriptionId,
            target.status,
            target.attempts ?? 0,
            target.lastAttemptAt || delivery.updatedAt || new Date().toISOString(),
            delivery.updatedAt || new Date().toISOString(),
          );
        }
      }
    }
  } catch (error) {
    console.error(
      "Could not import the legacy push store:",
      error instanceof Error ? error.message : error,
    );
  }

  db.prepare("INSERT OR REPLACE INTO store_meta (key, value) VALUES ('legacy_migrated', ?)").run(
    new Date().toISOString(),
  );
}

function pruneSent(db: SqliteDatabase, now = Date.now()): void {
  const cutoff = new Date(now - SENT_RETENTION_MS).toISOString();
  try {
    db.prepare("DELETE FROM alert_sent WHERE sent_at < ?").run(cutoff);
    db.prepare("DELETE FROM alert_deliveries WHERE updated_at < ?").run(cutoff);
  } catch {
    // A failed prune must not block a live alert.
  }
}

export function getStoredVapidKeys(): { publicKey: string; privateKey: string } | null {
  const db = openStore();
  if (!db) return null;
  const row = db.prepare("SELECT public_key, private_key FROM push_vapid WHERE id = 1").get();
  const publicKey = typeof row?.public_key === "string" ? row.public_key : "";
  const privateKey = typeof row?.private_key === "string" ? row.private_key : "";
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

export function setStoredVapidKeys(keys: { publicKey: string; privateKey: string }): void {
  const db = openStore();
  if (!db) return;
  db.prepare(
    "INSERT INTO push_vapid (id, public_key, private_key) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET public_key = excluded.public_key, private_key = excluded.private_key",
  ).run(keys.publicKey, keys.privateKey);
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

export function getSubscription(
  platform: PushPlatform,
  key: string,
): PushSubscriptionRecord | null {
  const db = openStore();
  if (!db) return null;
  const row = db
    .prepare("SELECT record FROM push_subscriptions WHERE id = ?")
    .get(subscriptionId(platform, key));
  return parseSubscription(row?.record);
}

export function listSubscriptions(): PushSubscriptionRecord[] {
  const db = openStore();
  if (!db) return [];
  const rows = db
    .prepare("SELECT record FROM push_subscriptions ORDER BY created_at ASC")
    .all();
  return rows
    .map((row) => parseSubscription(row.record))
    .filter((record): record is PushSubscriptionRecord => record !== null);
}

export function upsertSubscription(input: {
  platform: PushPlatform;
  web?: WebPushSubscription;
  token?: string;
  schools: string[];
}): PushSubscriptionRecord | null {
  const db = openStore();
  if (!db) return null;
  const key = input.platform === "web" ? input.web?.endpoint : input.token;
  if (!key) return null;
  const id = subscriptionId(input.platform, key);
  const existing = getSubscription(input.platform, key);
  if (!existing) {
    const countRow = db.prepare("SELECT COUNT(*) AS count FROM push_subscriptions").get();
    if (Number(countRow?.count ?? 0) >= MAX_SUBSCRIPTIONS) return null;
  }

  const schools = Array.from(
    new Set(
      (Array.isArray(input.schools) ? input.schools : [])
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
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  db.prepare(
    `INSERT INTO push_subscriptions (id, record, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET record = excluded.record, updated_at = excluded.updated_at`,
  ).run(id, JSON.stringify(record), record.createdAt, now);
  return record;
}

export function removeSubscriptionById(id: string): boolean {
  const db = openStore();
  if (!db) return false;
  const result = db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

export function removeSubscription(platform: PushPlatform, key: string): boolean {
  return removeSubscriptionById(subscriptionId(platform, key));
}

export function wasGameAlertSent(gameId: string): boolean {
  const db = openStore();
  if (!db) return false;
  const sent = db.prepare("SELECT 1 AS found FROM alert_sent WHERE game_id = ?").get(gameId);
  if (sent) return true;
  const rows = db
    .prepare("SELECT status FROM alert_deliveries WHERE game_id = ?")
    .all(gameId);
  if (rows.length === 0) return false;
  // A game is complete only when every target got the alert or its token is
  // gone. Failed and skipped targets stay open for a per-device retry.
  return rows.every((row) => row.status === "sent" || row.status === "gone");
}

export function markGameAlertSent(gameId: string): void {
  const db = openStore();
  if (!db) return;
  pruneSent(db);
  db.prepare(
    "INSERT INTO alert_sent (game_id, sent_at) VALUES (?, ?) ON CONFLICT(game_id) DO UPDATE SET sent_at = excluded.sent_at",
  ).run(gameId, new Date().toISOString());
}

/** Per-device state for one game's alert, or null when none was recorded. */
export function getAlertDelivery(gameId: string): AlertDeliveryRecord | null {
  const db = openStore();
  if (!db) return null;
  const rows = db
    .prepare(
      "SELECT subscription_id, status, attempts, last_attempt_at, updated_at FROM alert_deliveries WHERE game_id = ?",
    )
    .all(gameId);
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
export function recordAlertDelivery(
  gameId: string,
  subscriptionId: string,
  status: AlertDeliveryStatus,
): AlertDeliveryRecord {
  const db = openStore();
  if (!db) {
    return {
      targets: { [subscriptionId]: { status, attempts: 1, lastAttemptAt: new Date().toISOString() } },
      updatedAt: new Date().toISOString(),
    };
  }
  const previous = db
    .prepare(
      "SELECT attempts FROM alert_deliveries WHERE game_id = ? AND subscription_id = ?",
    )
    .get(gameId, subscriptionId);
  const now = new Date().toISOString();
  const attempts = Number(previous?.attempts ?? 0) + 1;
  db.prepare(
    `INSERT INTO alert_deliveries
     (game_id, subscription_id, status, attempts, last_attempt_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(game_id, subscription_id) DO UPDATE SET
       status = excluded.status,
       attempts = excluded.attempts,
       last_attempt_at = excluded.last_attempt_at,
       updated_at = excluded.updated_at`,
  ).run(gameId, subscriptionId, status, attempts, now, now);
  return getAlertDelivery(gameId) ?? { targets: {}, updatedAt: now };
}

/** True when this device already got the alert or its token is gone. */
export function wasAlertDeliveredTo(gameId: string, subscriptionId: string): boolean {
  const db = openStore();
  if (!db) return false;
  const row = db
    .prepare(
      "SELECT status FROM alert_deliveries WHERE game_id = ? AND subscription_id = ?",
    )
    .get(gameId, subscriptionId);
  return row?.status === "sent" || row?.status === "gone";
}
