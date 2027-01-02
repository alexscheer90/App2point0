import { useSyncExternalStore } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { Game } from "@shared/schema";
import {
  MAX_LIVE_ACTIVITIES_PER_DEVICE,
  isLiveActivityFinished,
  isLiveActivitySport,
  isValidLiveActivityId,
  isValidLiveActivitySecret,
  LIVE_ACTIVITY_SECRET_HEADER,
  type LiveActivityClientRecord,
  type LiveActivityContentState,
  type LiveActivityPlatform,
  type LiveActivityStartResponse,
} from "@shared/liveActivities";
import { apiUrl } from "./apiBase";
import { getInstallationId } from "./installation";
import { LIVE_ACTIVITIES_STORAGE_KEY } from "./storageKeys";
import {
  addNativeTokenListener,
  getNativePushToken,
  getPushConfig,
  syncNotificationPreferences,
} from "./pushAlerts";
import {
  getNotificationPreferences,
  toggleNotificationEvent,
} from "./notificationPreferences";
import { openAppLink } from "./appDeepLink";

/**
 * Follow Live on the phone apps.
 *
 * Tapping Follow Live registers the game with the server and starts a native
 * activity: an ActivityKit Live Activity on iPhone, or an ongoing live-score
 * notification on Android. Updates then come from the server push path, so the
 * app can be closed. The website has no native activity; there the same button
 * adds the game to the reader's specific-game notification list instead.
 */

interface NativeSupport {
  supported: boolean;
  reason?: string;
  pushTokens?: boolean;
  liveUpdates?: boolean;
  permission?: string;
}

interface NativeActiveItem {
  activityId: string;
  gameId?: string;
  state?: LiveActivityContentState | Record<string, unknown>;
  startedAt?: number;
  pushToken?: string;
}

interface NativeLiveActivityPlugin {
  isSupported(): Promise<NativeSupport>;
  checkPermissions?(): Promise<{ receive?: string }>;
  requestPermission?(): Promise<{ receive?: string }>;
  requestPermissions?(): Promise<{ receive?: string }>;
  start(options: {
    activityId: string;
    gameId: string;
    state: LiveActivityContentState;
  }): Promise<Record<string, unknown>>;
  update(options: {
    activityId: string;
    state: LiveActivityContentState;
  }): Promise<Record<string, unknown>>;
  end(options: { activityId: string; state?: LiveActivityContentState; immediate?: boolean }): Promise<Record<string, unknown>>;
  endAll(): Promise<Record<string, unknown>>;
  getActive(): Promise<{ activities?: NativeActiveItem[]; supported?: boolean }>;
  consumePendingLink?(): Promise<{ path?: string | null; url?: string | null }>;
  addListener(
    eventName: string,
    listener: (data: Record<string, unknown>) => void,
  ): Promise<PluginListenerHandle>;
}

const LiveActivity = registerPlugin<NativeLiveActivityPlugin>("LiveActivity");

export interface FollowLiveResult {
  ok: boolean;
  activityId?: string;
  message?: string;
}

const EMPTY_RECORDS: LiveActivityClientRecord[] = [];

function currentPlatform(): LiveActivityPlatform | null {
  if (!Capacitor.isNativePlatform()) return null;
  const platform = Capacitor.getPlatform();
  if (platform === "ios") return "ios";
  if (platform === "android") return "android";
  return null;
}

/** True on an iPhone or Android app where a native Live Activity can start. */
export function isNativeLiveActivityPlatform(): boolean {
  return currentPlatform() !== null;
}

function secureRandomBytes(length: number): Uint8Array | null {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(length);
      crypto.getRandomValues(bytes);
      return bytes;
    }
  } catch {
    // A device without a secure random source must not create a weak credential.
  }
  return null;
}

/**
 * Create the activity id from cryptographically secure randomness. Returns
 * null instead of falling back to a weaker generator.
 */
function newActivityId(): string | null {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to secure random bytes below.
  }
  const bytes = secureRandomBytes(16);
  if (!bytes) return null;
  // Format the 16 random bytes as an RFC 4122 version 4 UUID.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function base64UrlNoPadding(bytes: Uint8Array): string {
  let encoded = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const third = index + 2 < bytes.length ? bytes[index + 2] : 0;
    encoded += BASE64URL_ALPHABET[first >> 2];
    encoded += BASE64URL_ALPHABET[((first & 0x03) << 4) | (second >> 4)];
    if (index + 1 < bytes.length) {
      encoded += BASE64URL_ALPHABET[((second & 0x0f) << 2) | (third >> 6)];
    }
    if (index + 2 < bytes.length) {
      encoded += BASE64URL_ALPHABET[third & 0x3f];
    }
  }
  return encoded;
}

/**
 * Create the installation-scoped activity credential from 32 bytes of
 * cryptographically secure randomness. Returns null (never a weaker value)
 * when the device has no secure random source.
 */
function newActivitySecret(): string | null {
  const bytes = secureRandomBytes(32);
  if (!bytes) return null;
  const secret = base64UrlNoPadding(bytes);
  return isValidLiveActivitySecret(secret) ? secret : null;
}

function parseRecords(raw: string | null): LiveActivityClientRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const records: LiveActivityClientRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const value = item as Record<string, unknown>;
      const activityId = typeof value.activityId === "string" ? value.activityId : "";
      const gameId = typeof value.gameId === "string" ? value.gameId : "";
      const platform = value.platform === "ios" || value.platform === "android" ? value.platform : null;
      if (!isValidLiveActivityId(activityId) || !gameId || !platform || seen.has(activityId)) continue;
      seen.add(activityId);
      const activitySecret =
        typeof value.activitySecret === "string" && isValidLiveActivitySecret(value.activitySecret)
          ? value.activitySecret
          : undefined;
      records.push({
        activityId,
        gameId,
        platform,
        startedAt:
          typeof value.startedAt === "string" && value.startedAt
            ? value.startedAt
            : new Date().toISOString(),
        ...(activitySecret ? { activitySecret } : {}),
      });
    }
    return records.slice(-MAX_LIVE_ACTIVITIES_PER_DEVICE);
  } catch {
    return [];
  }
}

function readRecords(): LiveActivityClientRecord[] {
  if (typeof window === "undefined") return EMPTY_RECORDS;
  try {
    return parseRecords(window.localStorage.getItem(LIVE_ACTIVITIES_STORAGE_KEY));
  } catch {
    return EMPTY_RECORDS;
  }
}

let currentRecords: LiveActivityClientRecord[] = readRecords();
const recordListeners = new Set<() => void>();

function emitRecords(): void {
  recordListeners.forEach((listener) => listener());
}

function persistRecords(next: LiveActivityClientRecord[]): void {
  currentRecords = next.slice(-MAX_LIVE_ACTIVITIES_PER_DEVICE);
  if (typeof window !== "undefined") {
    try {
      if (currentRecords.length === 0) {
        window.localStorage.removeItem(LIVE_ACTIVITIES_STORAGE_KEY);
      } else {
        window.localStorage.setItem(LIVE_ACTIVITIES_STORAGE_KEY, JSON.stringify(currentRecords));
      }
    } catch {
      // Blocked storage keeps the active list in memory for this session.
    }
  }
  emitRecords();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== LIVE_ACTIVITIES_STORAGE_KEY) return;
    currentRecords = readRecords();
    emitRecords();
  });
}

export function getLiveActivityRecords(): LiveActivityClientRecord[] {
  return currentRecords;
}

export function subscribeLiveActivityRecords(listener: () => void): () => void {
  recordListeners.add(listener);
  return () => recordListeners.delete(listener);
}

/** Active native live activities on this device, for buttons and launch sync. */
export function useLiveActivityRecords(): LiveActivityClientRecord[] {
  return useSyncExternalStore(subscribeLiveActivityRecords, () => currentRecords);
}

function findRecordsForGame(gameId: string): LiveActivityClientRecord[] {
  return currentRecords.filter((record) => record.gameId === gameId);
}

/** Local follow state on a phone. The website uses notification scope instead. */
export function isFollowingGame(gameId: string): boolean {
  if (!gameId) return false;
  if (isNativeLiveActivityPlatform()) {
    return findRecordsForGame(gameId).length > 0;
  }
  return getNotificationPreferences().scope.events.includes(gameId);
}

function removeRecord(activityId: string): void {
  pendingTokens.delete(activityId);
  latestTokens.delete(activityId);
  postedTokens.delete(activityId);
  const next = currentRecords.filter((record) => record.activityId !== activityId);
  if (next.length !== currentRecords.length) persistRecords(next);
}

async function requestJson<T>(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ ok: boolean; status: number; data: T | null; message?: string }> {
  try {
    const headers: Record<string, string> = {
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(options.headers ?? {}),
    };
    const response = await fetch(apiUrl(path), {
      method: options.method ?? "GET",
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
    let data: Record<string, unknown> | null = null;
    try {
      data = (await response.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }
    const message =
      typeof data?.error === "string"
        ? data.error
        : typeof data?.message === "string"
          ? data.message
          : undefined;
    return { ok: response.ok, status: response.status, data: data as T | null, message };
  } catch (error) {
    const timeout = error instanceof Error && /timeout|abort/i.test(error.message);
    return {
      ok: false,
      status: 0,
      data: null,
      message: timeout
        ? "The live tracking service did not answer. Try again."
        : "Could not reach the live tracking service. Check your connection and try again.",
    };
  }
}

// ---------------------------------------------------------------------------
// Server token registration and cleanup
// ---------------------------------------------------------------------------

const pendingTokens = new Map<string, string>();
// Newest token seen from ActivityKit, even if it arrived before the local
// record was adopted after a process launch.
const latestTokens = new Map<string, string>();
// Last token the server accepted, so a reconcile does not post it again.
const postedTokens = new Map<string, string>();
let tokenRetryTimer: number | null = null;

function activitySecretFor(activityId: string): string | undefined {
  return currentRecords.find((record) => record.activityId === activityId)?.activitySecret;
}

function activityHeaders(secret: string | undefined): Record<string, string> {
  return secret ? { [LIVE_ACTIVITY_SECRET_HEADER]: secret } : {};
}

async function postActivityToken(activityId: string, token: string): Promise<void> {
  const clean = token.trim();
  if (!activityId || clean.length < 20) return;
  if (postedTokens.get(activityId) === clean && !pendingTokens.has(activityId)) return;
  const result = await requestJson<{ ok?: boolean }>(
    `/api/live-activities/${encodeURIComponent(activityId)}/token`,
    {
      method: "POST",
      body: { token: clean },
      headers: activityHeaders(activitySecretFor(activityId)),
    },
  );
  if (result.ok) {
    pendingTokens.delete(activityId);
    postedTokens.set(activityId, clean);
    if (latestTokens.get(activityId) === clean) latestTokens.delete(activityId);
    return;
  }
  if (result.status === 404 || result.status === 409) {
    // The server no longer tracks this activity (ended, stopped or unknown).
    removeRecord(activityId);
    return;
  }
  if (result.status === 403) {
    // The local record has no matching credential (for example after local
    // storage was cleared). Do not loop retries; server pushes may still work.
    pendingTokens.delete(activityId);
    return;
  }
  pendingTokens.set(activityId, clean);
  scheduleTokenRetry();
}

function scheduleTokenRetry(): void {
  if (tokenRetryTimer || pendingTokens.size === 0 || typeof window === "undefined") return;
  tokenRetryTimer = window.setTimeout(() => {
    tokenRetryTimer = null;
    void flushPendingTokens();
  }, 20_000);
}

async function flushPendingTokens(): Promise<void> {
  if (pendingTokens.size === 0) return;
  for (const [activityId, token] of Array.from(pendingTokens.entries())) {
    if (!currentRecords.some((record) => record.activityId === activityId)) {
      pendingTokens.delete(activityId);
      continue;
    }
    await postActivityToken(activityId, token);
  }
  if (pendingTokens.size > 0) scheduleTokenRetry();
}

/** Called by the native token listener; exported for tests and launch sync. */
export function acceptLiveActivityToken(activityId: string, token: string): void {
  const clean = token.trim();
  if (!isValidLiveActivityId(activityId) || clean.length < 20) return;
  latestTokens.set(activityId, clean);
  if (!currentRecords.some((record) => record.activityId === activityId)) return;
  if (postedTokens.get(activityId) === clean) return;
  void postActivityToken(activityId, clean);
}

async function syncStoredTokens(): Promise<void> {
  for (const [activityId, token] of Array.from(latestTokens.entries())) {
    if (!currentRecords.some((record) => record.activityId === activityId)) continue;
    if (postedTokens.get(activityId) === token) continue;
    await postActivityToken(activityId, token);
  }
}

const PENDING_STOPS_KEY = "mac-live-activity-stops-pending-v1";

interface PendingLiveStop {
  activityId: string;
  activitySecret?: string;
}

function readPendingStops(): PendingLiveStop[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PENDING_STOPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const items: PendingLiveStop[] = [];
    for (const value of parsed) {
      if (!value || typeof value !== "object") continue;
      const item = value as Record<string, unknown>;
      const activityId = typeof item.activityId === "string" ? item.activityId : "";
      if (!isValidLiveActivityId(activityId) || seen.has(activityId)) continue;
      seen.add(activityId);
      const secret =
        typeof item.activitySecret === "string" && isValidLiveActivitySecret(item.activitySecret)
          ? item.activitySecret
          : undefined;
      items.push({ activityId, ...(secret ? { activitySecret: secret } : {}) });
    }
    return items.slice(-MAX_LIVE_ACTIVITIES_PER_DEVICE);
  } catch {
    return [];
  }
}

function writePendingStops(items: PendingLiveStop[]): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) window.localStorage.removeItem(PENDING_STOPS_KEY);
    else window.localStorage.setItem(PENDING_STOPS_KEY, JSON.stringify(items));
  } catch {
    // Blocked storage still lets the direct stop request run.
  }
}

function queuePendingStop(activityId: string, activitySecret?: string): void {
  if (!isValidLiveActivityId(activityId)) return;
  const existing = readPendingStops().filter((item) => item.activityId !== activityId);
  writePendingStops([...existing, { activityId, ...(activitySecret ? { activitySecret } : {}) }]);
}

function clearPendingStop(activityId: string): void {
  const pending = readPendingStops();
  const next = pending.filter((item) => item.activityId !== activityId);
  if (next.length !== pending.length) writePendingStops(next);
}

async function sendStopRequest(activityId: string, activitySecret?: string): Promise<boolean> {
  const result = await requestJson(`/api/live-activities/${encodeURIComponent(activityId)}`, {
    method: "DELETE",
    headers: activityHeaders(activitySecret),
  });
  // 404, 409 and 403 mean the server already ended, forgot or protects this activity.
  return result.ok || result.status === 403 || result.status === 404 || result.status === 409;
}

async function flushPendingStops(): Promise<void> {
  const pending = readPendingStops();
  if (pending.length === 0) return;
  const remaining: PendingLiveStop[] = [];
  for (const item of pending) {
    const done = await sendStopRequest(item.activityId, item.activitySecret);
    if (!done) remaining.push(item);
  }
  writePendingStops(remaining);
}

async function stopServerRecord(
  activityId: string,
  activitySecret: string | undefined = activitySecretFor(activityId),
): Promise<void> {
  pendingTokens.delete(activityId);
  latestTokens.delete(activityId);
  postedTokens.delete(activityId);
  // Save the stop before the request so a manual stop while offline, or an app
  // kill during the request, still reaches the server on a later launch.
  queuePendingStop(activityId, activitySecret);
  const done = await sendStopRequest(activityId, activitySecret);
  if (done) clearPendingStop(activityId);
}

// ---------------------------------------------------------------------------
// Native listeners and launch reconciliation
// ---------------------------------------------------------------------------

let listenersReady: Promise<void> | null = null;
let initialized = false;
let reconcileInFlight = false;
let lastReconcileAt = 0;

// Android Live Activity rows are addressed by the device FCM token. When FCM
// rotates that token while the app is running, send it for every active game.
let tokenRotationHooked = false;
function hookTokenRotation(): void {
  if (tokenRotationHooked || currentPlatform() !== "android") return;
  tokenRotationHooked = true;
  addNativeTokenListener((token, platform) => {
    if (platform !== "android") return;
    for (const record of currentRecords) {
      if (record.platform === "android") acceptLiveActivityToken(record.activityId, token);
    }
  });
}

async function ensureNativeListeners(): Promise<void> {
  if (currentPlatform() === null) return;
  if (listenersReady) return listenersReady;
  listenersReady = (async () => {
    try {
      await LiveActivity.addListener("token", (data) => {
        const activityId = typeof data.activityId === "string" ? data.activityId : "";
        const token = typeof data.token === "string" ? data.token : "";
        // acceptLiveActivityToken keeps the token even before the local record
        // arrives, so a fast token event is not lost.
        acceptLiveActivityToken(activityId, token);
      });
    } catch {
      // An older native shell may not emit token events. The activity still runs.
    }
    try {
      await LiveActivity.addListener("activityState", (data) => {
        const activityId = typeof data.activityId === "string" ? data.activityId : "";
        const state = typeof data.state === "string" ? data.state : "";
        if (!activityId) return;
        if (state === "ended" || state === "dismissed") {
          if (currentRecords.some((record) => record.activityId === activityId)) {
            const secret = activitySecretFor(activityId);
            removeRecord(activityId);
            pendingTokens.delete(activityId);
            void stopServerRecord(activityId, secret);
          }
        }
      });
    } catch {
      // Optional event on some platform versions.
    }
    try {
      await LiveActivity.addListener("liveActivityLink", (data) => {
        const path = typeof data.path === "string" ? data.path : typeof data.url === "string" ? data.url : "";
        if (path) openAppLink(path);
      });
    } catch {
      // Only the Android plugin emits tap links.
    }
  })();
  return listenersReady;
}

async function consumeNativePendingLink(): Promise<void> {
  if (currentPlatform() === null) return;
  try {
    if (typeof LiveActivity.consumePendingLink !== "function") return;
    const result = await LiveActivity.consumePendingLink();
    const path = result?.path ?? result?.url ?? "";
    if (path) openAppLink(path);
  } catch {
    // No link or an older shell.
  }
}

async function reconcileNativeActivities(force = false): Promise<void> {
  if (currentPlatform() === null) return;
  if (reconcileInFlight) return;
  const now = Date.now();
  if (!force && now - lastReconcileAt < 15_000) return;
  lastReconcileAt = now;
  reconcileInFlight = true;
  try {
    await ensureNativeListeners();
    await consumeNativePendingLink();

    let nativeActive: NativeActiveItem[] = [];
    try {
      const active = await LiveActivity.getActive();
      nativeActive = Array.isArray(active?.activities) ? active.activities : [];
    } catch {
      // Keep the saved list when the native shell cannot answer.
      return;
    }

    const activeById = new Map<string, NativeActiveItem>();
    for (const item of nativeActive) {
      if (item && typeof item.activityId === "string") activeById.set(item.activityId, item);
    }

    // Activities that no longer exist on the device are removed locally. Their
    // server rows are ended too, in case the user dismissed the activity.
    for (const record of [...currentRecords]) {
      if (!activeById.has(record.activityId)) {
        const secret = record.activitySecret;
        removeRecord(record.activityId);
        pendingTokens.delete(record.activityId);

        void stopServerRecord(record.activityId, secret);
      }
    }

    // Activities still shown by the phone (for example after the app process
    // was killed) are adopted so Follow Live shows the right state.
    const platform = currentPlatform();
    if (platform) {
      for (const item of nativeActive) {
        if (!item?.activityId || !isValidLiveActivityId(item.activityId)) continue;
        if (typeof item.pushToken === "string" && item.pushToken.length >= 20) {
          acceptLiveActivityToken(item.activityId, item.pushToken);
        }
        if (currentRecords.some((r) => r.activityId === item.activityId)) continue;
        const gameId =
          typeof item.gameId === "string" && item.gameId
            ? item.gameId
            : typeof (item.state as { gameId?: unknown } | undefined)?.gameId === "string"
              ? String((item.state as { gameId?: unknown }).gameId)
              : "";
        if (!gameId) continue;
        const adopted: LiveActivityClientRecord = {
          activityId: item.activityId,
          gameId,
          platform,
          startedAt: item.startedAt ? new Date(item.startedAt).toISOString() : new Date().toISOString(),
        };
        if (!currentRecords.some((record) => record.activityId === item.activityId)) {
          persistRecords([...currentRecords, adopted]);
        }
        if (typeof item.pushToken === "string" && item.pushToken.length >= 20) {
          acceptLiveActivityToken(item.activityId, item.pushToken);
        }
      }
    }

    // Send any token that arrived before its record was saved or adopted.
    await syncStoredTokens();

    // Ask the server whether each saved activity is still active. A finished
    // game ends the native card even if the final push did not arrive.
    for (const record of [...currentRecords]) {
      const status = await requestJson<{ status?: string }>(
        `/api/live-activities/${encodeURIComponent(record.activityId)}`,
        { headers: activityHeaders(record.activitySecret) },
      );
      if (status.ok && status.data && status.data.status === "ended") {
        try {
          await LiveActivity.end({ activityId: record.activityId, immediate: true });
        } catch {
          // The activity may already be gone.
        }
        removeRecord(record.activityId);
        pendingTokens.delete(record.activityId);
      } else if (status.status === 403) {
        // The server row is protected by a credential this record does not have
        // (for example after local storage was cleared). Keep the local card;
        // server push updates may still reach it.
      } else if (status.status === 404) {
        // A server restart with no durable row: end the orphaned local card.
        try {
          await LiveActivity.end({ activityId: record.activityId, immediate: true });
        } catch {
          // Already gone.
        }
        removeRecord(record.activityId);
        pendingTokens.delete(record.activityId);
      }
    }

    await flushPendingTokens();
  } finally {
    reconcileInFlight = false;
  }
}

/**
 * Called once when the app starts. It attaches the Live Activity push-token
 * and tap listeners, adopts live cards that survived a process restart, ends
 * cards whose game is over, and sends any token that still needs to reach the
 * server. It never starts an activity without a tap.
 */
export async function initLiveActivitiesOnLaunch(): Promise<void> {
  if (currentPlatform() === null) return;
  if (initialized) {
    void reconcileNativeActivities();
    return;
  }
  initialized = true;
  hookTokenRotation();
  await flushPendingStops();
  await reconcileNativeActivities(true);
  if (typeof window !== "undefined") {
    window.addEventListener("online", () => {
      void flushPendingStops();
      void reconcileNativeActivities(true);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        void flushPendingStops();
        void reconcileNativeActivities();
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Start and stop
// ---------------------------------------------------------------------------

export interface FollowLiveEligibility {
  eligible: boolean;
  /** Short explanation shown when the button is unavailable. */
  reason?: string;
  /** True when the game is scheduled but outside the 24-hour Live window. */
  opensLater?: boolean;
}

/**
 * Whether a Follow Live button can be shown for this game. The server repeats
 * these checks, so a stale page cannot start a finished or unsupported game.
 */
export function followLiveEligibility(game: Game | null | undefined, now = Date.now()): FollowLiveEligibility {
  if (!game) return { eligible: false, reason: "Game details are not ready yet." };
  if (!isLiveActivitySport(game.sportId)) {
    return { eligible: false, reason: "Live tracking is not available for this sport yet." };
  }
  if (isLiveActivityFinished(game.status)) {
    return { eligible: false, reason: "This game has ended." };
  }
  if (game.status === "scheduled") {
    const start = Date.parse(game.startTime || game.scheduledTime || "");
    if (!Number.isFinite(start)) {
      return { eligible: false, reason: "The start time is not confirmed yet." };
    }
    if (start - now > 24 * 60 * 60 * 1000) {
      return { eligible: false, opensLater: true, reason: "Follow Live opens 24 hours before game time." };
    }
    if (now - start > 12 * 60 * 60 * 1000) {
      return { eligible: false, reason: "This game is not active right now." };
    }
  }
  return { eligible: true };
}

function isExistingLiveRecord(record: LiveActivityClientRecord): boolean {
  return currentRecords.some((item) => item.activityId === record.activityId);
}

/**
 * Start following a game. On a phone this starts a native Live Activity (or
 * Android ongoing live notification). On the website it adds the game to the
 * reader's game-specific notification list. Must only be called from a tap.
 */
export async function startFollowingGame(
  gameId: string,
  options: { game?: Game } = {},
): Promise<FollowLiveResult> {
  const id = gameId.trim();
  if (!id) return { ok: false, message: "This game has no id." };
  const platform = currentPlatform();

  if (!platform) {
    const prefs = getNotificationPreferences();
    const already = prefs.scope.events.includes(id);
    const enabled = toggleNotificationEvent(id, !already);
    if (prefs.enabled) void syncNotificationPreferences().catch(() => {});
    if (!enabled) {
      return { ok: true, message: "Removed this game from your game alerts." };
    }
    if (!prefs.enabled) {
      return {
        ok: true,
        message:
          "Game added to your alert list. Live Activities are available in the iPhone and Android apps; turn on notifications in Settings to get alerts on this device.",
      };
    }
    if (!Object.values(prefs.categories).some(Boolean)) {
      return {
        ok: true,
        message: "Game added. Choose at least one notification type in Settings to get alerts.",
      };
    }
    return {
      ok: true,
      message:
        "Game alerts are on for this game. Live Activities on the Lock Screen are available in the iPhone and Android apps.",
    };
  }

  if (options.game) {
    const eligibility = followLiveEligibility(options.game);
    if (!eligibility.eligible) {
      return { ok: false, message: eligibility.reason ?? "Live tracking is not available for this game." };
    }
  }

  if (currentRecords.some((record) => record.gameId === id)) {
    return { ok: true, message: "You are already following this game live." };
  }
  if (currentRecords.length >= MAX_LIVE_ACTIVITIES_PER_DEVICE) {
    return {
      ok: false,
      message: `Stop following another game first. You can follow up to ${MAX_LIVE_ACTIVITIES_PER_DEVICE} games live at once.`,
    };
  }

  // Native Live Activities receive their score updates through APNs/FCM. If the
  // server push service is not configured for this platform, disable the
  // feature instead of starting a card that can never update.
  try {
    const pushReady = (await getPushConfig()).platforms[platform];
    if (!pushReady) {
      return {
        ok: false,
        message: "Live tracking is not available yet. Server push notifications are not configured.",
      };
    }
  } catch {
    return {
      ok: false,
      message: "Could not check Live tracking availability. Check your connection and try again.",
    };
  }

  let support: NativeSupport;
  try {
    support = await LiveActivity.isSupported();
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    const detail = error instanceof Error ? error.message : "";
    if (code === "UNIMPLEMENTED" || /not implemented/i.test(detail)) {
      return {
        ok: false,
        message:
          "Live tracking is not available in this app build. Install the latest Mobile #MACtion update, then try again.",
      };
    }
    return {
      ok: false,
      message: "Could not check Live tracking on this phone. Close and reopen the app, then try again.",
    };
  }
  if (!support?.supported) {
    return {
      ok: false,
      message:
        support?.reason ||
        "Live Activities are not available on this device. Turn them on in iPhone Settings, then try again.",
    };
  }

  if (platform === "android") {
    try {
      const currentPermission = await LiveActivity.checkPermissions?.();
      if (currentPermission?.receive !== "granted") {
        const requested = await LiveActivity.requestPermissions?.();
        if (requested?.receive !== "granted") {
          return {
            ok: false,
            message:
              "Notifications are blocked. Turn them on in your phone settings, then try again.",
          };
        }
      }
    } catch {
      // The start call below checks permission too and gives the final answer.
    }
  }

  const activityId = newActivityId();
  const activitySecret = newActivitySecret();
  if (!activityId || !activitySecret) {
    return {
      ok: false,
      message:
        "Live tracking needs secure random support on this device. Update the app or device, then try again.",
    };
  }
  const installationId = await getInstallationId();
  const started = await requestJson<LiveActivityStartResponse>("/api/live-activities/start", {
    method: "POST",
    body: {
      platform,
      gameId: id,
      activityId,
      activitySecret,
      ...(installationId ? { installationId } : {}),
    },
  });
  if (!started.ok || !started.data?.state) {
    return {
      ok: false,
      message:
        started.message ||
        (started.status === 409
          ? "Follow Live is not available for this game right now."
          : "Could not start live tracking. Try again."),
    };
  }

  const state = started.data.state;
  // Save the local record before the native start call so an ActivityKit push
  // token that arrives while start is still resolving is not dropped.
  const record: LiveActivityClientRecord = {
    activityId,
    gameId: id,
    platform,
    startedAt: new Date().toISOString(),
    activitySecret,
  };
  if (!isExistingLiveRecord(record)) {
    persistRecords([...currentRecords, record]);
  }
  try {
    await ensureNativeListeners();
    await LiveActivity.start({ activityId, gameId: id, state });
  } catch (error) {
    removeRecord(activityId);
    pendingTokens.delete(activityId);
    void stopServerRecord(activityId, activitySecret);
    return {
      ok: false,
      message:
        error instanceof Error && error.message
          ? error.message
          : "Could not start the Live Activity on this device.",
    };
  }

  let androidTokenMissing = false;
  if (platform === "android") {
    // Android live updates use FCM, addressed by the device token. The server
    // keeps it in the live activity row, separate from notification records.
    const token = await getNativePushToken();
    if (token) await postActivityToken(activityId, token);
    else androidTokenMissing = true;
  }

  if (!started.data.pushConfigured) {
    return {
      ok: true,
      activityId,
      message:
        "Followed on this phone. Live score updates need push credentials on the server; until then the card shows the score at the moment you started.",
    };
  }
  if (androidTokenMissing) {
    return {
      ok: true,
      activityId,
      message:
        "Live card started, but the push service did not return a device token. Updates may not arrive until notifications are working on this phone.",
    };
  }
  return {
    ok: true,
    activityId,
    message:
      platform === "ios"
        ? "Live Activity started. Updates will appear on the Lock Screen and Dynamic Island."
        : "Live tracking started. Updates appear in your ongoing notification.",
  };
}

/**
 * Stop following one game, or a specific activity. On the website this removes
 * the game from the notification event list. Safe to call when not following.
 */
export async function stopFollowingGame(gameIdOrActivityId: string): Promise<void> {
  const key = gameIdOrActivityId.trim();
  if (!key) return;
  const platform = currentPlatform();
  if (!platform) {
    const prefs = getNotificationPreferences();
    if (prefs.scope.events.includes(key)) {
      toggleNotificationEvent(key, false);
      if (prefs.enabled) void syncNotificationPreferences().catch(() => {});
    }
    return;
  }

  const matches = currentRecords.filter(
    (record) => record.activityId === key || record.gameId === key,
  );
  if (matches.length === 0) return;
  for (const record of matches) {
    removeRecord(record.activityId);
    void stopServerRecord(record.activityId, record.activitySecret);
    try {
      await LiveActivity.end({ activityId: record.activityId, immediate: true });
    } catch {
      // The native activity may already be gone.
    }
  }
}

/** Stop every Live Activity on this device. Used by tests and future settings. */
export async function stopAllFollowingGames(): Promise<void> {
  if (!currentPlatform()) return;
  const entries = currentRecords.map((record) => ({
    id: record.activityId,
    secret: record.activitySecret,
  }));
  for (const { id, secret } of entries) {
    pendingTokens.delete(id);
    latestTokens.delete(id);
    postedTokens.delete(id);
    void stopServerRecord(id, secret);
  }
  persistRecords([]);
  try {
    await LiveActivity.endAll();
  } catch {
    // Nothing to end.
  }
}

/** Send the latest verified state to a running native activity (best effort). */
export async function updateFollowingGameState(
  gameId: string,
  state: LiveActivityContentState,
): Promise<void> {
  if (!currentPlatform()) return;
  const records = findRecordsForGame(gameId);
  const finished = isLiveActivityFinished(state.status);
  for (const record of records) {
    try {
      if (finished) {
        await LiveActivity.end({ activityId: record.activityId, state });
        removeRecord(record.activityId);
        void stopServerRecord(record.activityId, record.activitySecret);
      } else {
        await LiveActivity.update({ activityId: record.activityId, state });
      }
    } catch {
      // The server push path is the source of truth while the app is closed.
    }
  }
}
