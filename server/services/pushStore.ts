import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Push subscriptions and server keys kept in a small JSON file.
 *
 * The app has no accounts. A subscription is stored against an id made from
 * its push endpoint or device token, plus the schools that reader follows.
 * Nothing else about the reader is kept.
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

interface PushStoreData {
  vapid?: { publicKey: string; privateKey: string };
  subscriptions: Record<string, PushSubscriptionRecord>;
  /** Games whose alert is fully handled. Kept for old stores and quick checks. */
  sent: Record<string, string>;
  /** Per-device results, so a failed send is retried for that device only. */
  deliveries: Record<string, AlertDeliveryRecord>;
}

const STORE_PATH =
  process.env.PUSH_STORE_PATH?.trim() || path.join(process.cwd(), "data", "push-store.json");
const MAX_SUBSCRIPTIONS = 50_000;
const MAX_SCHOOLS = 60;
const SENT_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;

let store: PushStoreData | null = null;

function pruneSent(data: PushStoreData): void {
  const cutoff = Date.now() - SENT_RETENTION_MS;
  for (const [gameId, at] of Object.entries(data.sent)) {
    const time = Date.parse(at);
    if (!Number.isFinite(time) || time < cutoff) delete data.sent[gameId];
  }
  for (const [gameId, delivery] of Object.entries(data.deliveries)) {
    const time = Date.parse(delivery.updatedAt);
    if (!Number.isFinite(time) || time < cutoff) delete data.deliveries[gameId];
  }
}

function load(): PushStoreData {
  if (store) return store;
  try {
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8")) as Partial<PushStoreData>;
    store = {
      vapid: raw.vapid,
      subscriptions: raw.subscriptions && typeof raw.subscriptions === "object" ? raw.subscriptions : {},
      sent: raw.sent && typeof raw.sent === "object" ? raw.sent : {},
      deliveries:
        raw.deliveries && typeof raw.deliveries === "object" ? raw.deliveries : {},
    };
  } catch {
    store = { subscriptions: {}, sent: {}, deliveries: {} };
  }
  pruneSent(store);
  return store;
}

function save(): void {
  if (!store) return;
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
    const temp = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(store, null, 2));
    fs.renameSync(temp, STORE_PATH);
  } catch (error) {
    console.error("Could not save the push store:", error instanceof Error ? error.message : error);
  }
}

export function getStoredVapidKeys(): { publicKey: string; privateKey: string } | null {
  const keys = load().vapid;
  return keys?.publicKey && keys?.privateKey ? keys : null;
}

export function setStoredVapidKeys(keys: { publicKey: string; privateKey: string }): void {
  load().vapid = keys;
  save();
}

function subscriptionId(platform: PushPlatform, key: string): string {
  return crypto.createHash("sha256").update(`${platform}:${key}`).digest("hex").slice(0, 32);
}

export function getSubscription(
  platform: PushPlatform,
  key: string,
): PushSubscriptionRecord | null {
  return load().subscriptions[subscriptionId(platform, key)] ?? null;
}

export function listSubscriptions(): PushSubscriptionRecord[] {
  return Object.values(load().subscriptions);
}

export function upsertSubscription(input: {
  platform: PushPlatform;
  web?: WebPushSubscription;
  token?: string;
  schools: string[];
}): PushSubscriptionRecord | null {
  const data = load();
  const key = input.platform === "web" ? input.web?.endpoint : input.token;
  if (!key) return null;
  const id = subscriptionId(input.platform, key);
  const existing = data.subscriptions[id];
  if (!existing && Object.keys(data.subscriptions).length >= MAX_SUBSCRIPTIONS) return null;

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
  data.subscriptions[id] = record;
  save();
  return record;
}

export function removeSubscriptionById(id: string): boolean {
  const data = load();
  if (!data.subscriptions[id]) return false;
  delete data.subscriptions[id];
  save();
  return true;
}

export function removeSubscription(platform: PushPlatform, key: string): boolean {
  return removeSubscriptionById(subscriptionId(platform, key));
}

export function wasGameAlertSent(gameId: string): boolean {
  const data = load();
  if (data.sent[gameId]) return true;
  const delivery = data.deliveries[gameId];
  if (!delivery) return false;
  // A game is complete only when every target got the alert or its token is
  // gone. Failed and skipped targets stay open for a per-device retry.
  return Object.values(delivery.targets).every(
    (target) => target.status === "sent" || target.status === "gone",
  );
}

export function markGameAlertSent(gameId: string): void {
  const data = load();
  pruneSent(data);
  data.sent[gameId] = new Date().toISOString();
  save();
}

/** Per-device state for one game's alert, or null when none was recorded. */
export function getAlertDelivery(gameId: string): AlertDeliveryRecord | null {
  return load().deliveries[gameId] ?? null;
}

/** Save one device's send result and return the status for that device. */
export function recordAlertDelivery(
  gameId: string,
  subscriptionId: string,
  status: AlertDeliveryStatus,
): AlertDeliveryRecord {
  const data = load();
  const now = new Date().toISOString();
  const delivery = data.deliveries[gameId] ?? { targets: {}, updatedAt: now };
  const previous = delivery.targets[subscriptionId];
  delivery.targets[subscriptionId] = {
    status,
    attempts: (previous?.attempts ?? 0) + 1,
    lastAttemptAt: now,
  };
  delivery.updatedAt = now;
  data.deliveries[gameId] = delivery;
  save();
  return delivery;
}

/** True when this device already got the alert or its token is gone. */
export function wasAlertDeliveredTo(gameId: string, subscriptionId: string): boolean {
  const status = load().deliveries[gameId]?.targets[subscriptionId]?.status;
  return status === "sent" || status === "gone";
}
